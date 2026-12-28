import os
import subprocess


def service_options(env=None):
    if os.name != "nt":
        return {"start_new_session": True, "env": env}
    from launcher.windows_process import CREATE_BREAKAWAY_FROM_JOB, DETACHED_PROCESS, OWNED_JOB

    env = dict(os.environ if env is None else env)
    flags = DETACHED_PROCESS
    if env.pop(OWNED_JOB, None):
        flags |= CREATE_BREAKAWAY_FROM_JOB
    return {"creationflags": flags, "env": env}


def start_owned(argv, **options):
    if os.name == "nt":
        from launcher.windows_process import OwnedProcess

        return OwnedProcess(argv, **options)
    return subprocess.Popen(argv, stdin=subprocess.DEVNULL, **options)


def release_owned(child):
    if os.name == "nt":
        child.close_job()
