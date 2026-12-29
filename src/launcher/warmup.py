import errno
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

from launcher import prevue_plan as plan
from launcher.host import android_env, gradle_command
from launcher.locations import DUMP_INIT
from launcher.runtime import NO_GRADLEW, ResultError, err, fail
from launcher.seats import absolute, repo_key, repo_root


def now_ms():
    return time.time_ns() // 1_000_000


class Warmup:
    def __init__(self, launcher, given):
        self.launcher = launcher
        self.file = absolute(given["file"]) if given.get("file") else ""
        if self.file is None:
            fail(f"No such file: {given['file']}")
        project = given.get("project", "")
        place = project or self.file or launcher.call.cwd
        self.repo = repo_root(place)
        if not self.repo:
            fail(f"{NO_GRADLEW} ({place})")
        self.module = given.get("module", "")
        if not self.module:
            self.module, error = plan.locate_module(self.repo, self.file, True)
            if error:
                raise ResultError(error, 2)
        self.module = ":" + self.module.lstrip(":")
        self.variant = given.get("variant", "")
        self.resources = given.get("resourcesFrom", "")
        self.out = given.get("out", "")
        gj = launcher.gradle_jdk(self.repo, plan.module_dir(self.repo, self.module)) if self.variant else ""
        decision = launcher.plan(self.file, project, self.module)[0] if not self.variant else {}
        target = plan.warmup_target(self.repo, self.module, self.variant, self.resources, json.dumps(decision), gj)
        if target is None:
            raise ResultError(decision, 2)
        self.variant, by, self.java, self.java_source, self.combined_variant, self.host, self.host_variant = target
        self.given = by == "given"
        self.record = launcher.preparing(repo_key(self.repo))
        self.runs = self.record.with_name("warmup-runs.jsonl")
        self.calls = self.ms = 0

    def output(self, module, variant):
        return plan.dump_path(str(self.launcher.projects), self.repo, module, variant)

    def gradle(self, targets):
        props, tasks = [], []
        for i, (module, variant, output) in enumerate(targets):
            Path(output).parent.mkdir(parents=True, exist_ok=True)
            props += [f"-Dprevue.project.{i}={module}", f"-Dprevue.variant.{i}={variant}", f"-Dprevue.out.{i}={output}"]
            tasks.append(f"{module}:prevueDumpClasspath")
        wrapper = gradle_command(self.repo)
        env = android_env(JAVA_HOME=self.java or os.environ.get("JAVA_HOME", ""))
        with tempfile.TemporaryDirectory() as tmp, open(Path(tmp) / "gradle.log", "wb") as log:
            timing = str(Path(tmp) / "timing")
            Path(timing).touch()
            start = now_ms()
            try:
                code = subprocess.run(
                    [wrapper, "--init-script", str(DUMP_INIT), *props, f"-Dprevue.timing={timing}",
                     *tasks, "--no-configuration-cache", "-Dorg.gradle.isolated-projects=false", "-q"],
                    cwd=self.repo, env=env,
                    stdout=log, stderr=log).returncode
            except OSError as cause:
                code = 127 if cause.errno == errno.ENOENT else 126
                log.write((str(cause) + "\n").encode())
                log.flush()
            elapsed = plan.gradle_run(timing, start, now_ms(), code, str(self.runs), self.java,
                                      ["|".join(t) for t in targets], log.name, self.repo)
            output = Path(log.name).read_text(errors="replace")
        self.calls += 1
        self.ms += elapsed
        if code and plan.jdk_error(output):
            err(f"prevue: Gradle failed with a JDK error on {self.java} — the next warmup picks a JDK of another version")
        return code, output

    def dump(self, module, variant, output, given):
        err(f"prevue: calling Gradle once in {self.repo} ({module} / {variant})")
        code, log = self.gradle([(module, variant, output)])
        if log:
            sys.stderr.write(log)
        if code:
            retry, host, detail = plan.dump_failure(log, module, variant, given, self.resources, self.file, self.repo)
            return retry, host, detail, 2 if detail.get("need") == "choose" else 1
        if not nonempty(output):
            return "", "", {"ok": False, "error": f"The dump is empty — check that {module} has the android extension"}, 1
        return "", "", None, 0

    def use_host(self, host, variant):
        err(f"prevue: {self.module} is a KMP module — taking the dump of the app that includes it ({host} / {variant})")
        self.module, self.variant, self.given = host, variant, False
        self.resources = self.combined_variant = ""
        self.out = self.output(host, variant)

    def dump_primary(self):
        retry, host, failure, rc = self.dump(self.module, self.variant, self.out, self.given)
        if failure and host:
            self.use_host(*host.split("|", 1))
            retry, _, failure, rc = self.dump(self.module, self.variant, self.out, self.given)
        if failure and retry:
            err(f"prevue: there is no variant '{self.variant}' — picking {retry} by the rule and taking it again")
            self.variant = retry
            self.out = self.output(self.module, retry)
            _, _, failure, _ = self.dump(self.module, self.variant, self.out, self.given)
            rc = 1
        if failure:
            raise ResultError(failure, rc)

    def take_dumps(self):
        err(f"prevue: Gradle JDK = {self.java or '<none>'} ({self.java_source})")
        if self.host:
            self.use_host(self.host, self.host_variant)
        self.out = self.out or self.output(self.module, self.variant)
        together, combined_module, combined_output = False, "", ""
        if self.combined_variant:
            combined_module = ":" + self.resources.lstrip(":")
            combined_output = self.output(combined_module, self.combined_variant)
            err(f"prevue: calling Gradle once in {self.repo} ({self.module} / {self.variant} + {combined_module} / {self.combined_variant})")
            code, log = self.gradle([(self.module, self.variant, self.out),
                                     (combined_module, self.combined_variant, combined_output)])
            together = code == 0 and nonempty(self.out) and nonempty(combined_output)
            if together:
                sys.stderr.write(log)
            else:
                err("prevue: couldn't take both at once — taking them one by one")
        if not together:
            self.dump_primary()
        resources, choose = plan.warmup_resources(self.repo, self.module, self.variant, self.out, self.resources, self.file)
        if choose:
            raise ResultError(choose, 2)
        if not resources:
            return ""
        if resources == combined_module and together:
            return combined_output
        variant = plan.resource_variant(self.repo, resources, self.variant)
        output = self.output(resources, variant)
        retry, _, failure, _ = self.dump(resources, variant, output, False)
        if failure and retry:
            err(f"prevue: {resources} has no variant '{variant}' — picking {retry} by the rule and taking it again")
            output = self.output(resources, retry)
            _, _, failure, _ = self.dump(resources, retry, output, False)
        if failure:
            raise ResultError(failure, 1)
        return output

    def run(self):
        since = now_ms()
        resources = self.take_dumps()
        if self.java:
            self.runs.parent.mkdir(parents=True, exist_ok=True)
            self.runs.with_name("gradle-jdk").write_text(self.java + "\n")
        existing = self.launcher.seats.any_repo_servers(repo_key(self.repo))
        stop, others = plan.warmup_servers(existing, self.module, self.variant, str(self.launcher.root), self.file)
        for output in filter(None, (self.out, resources)):
            try:
                plan.stamp_build_files(output, self.repo, since / 1000)
            except (OSError, ValueError) as error:
                err(f"prevue: couldn't write build file fingerprints to {output} — {error}")
        for port in stop:
            self.launcher.restart(port)
        for port in stop:
            self.launcher.await_exit(port)
        result = plan.warmup_result(self.out, resources, self.file, self.java, self.java_source,
                                    str(self.calls), str(self.ms), str(self.runs), " ".join(stop), " ".join(others), self.repo)
        return result, 0


def nonempty(path):
    try:
        return Path(path).stat().st_size > 0
    except OSError:
        return False
