import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  measured,
  progress,
  changes,
  streamedWrites,
  boardCompletions,
  callsOf,
  summary,
  layerName,
} from './edit-latency/analysis.mts';
import { judged, readsTree, buildLog, prevueRow } from './edit-latency/android-report.mts';
import { usage, paired } from './edit-latency/report.mts';
import {
  bodyEdit,
  childEnv,
  projects,
  withPreview,
  withoutPreviews,
  size,
  padding,
  work,
} from './edit-latency/runtime.mts';
import { Borrowed, edited, outputs, previewsIn, stringsWith } from './android_cli_latency.mts';
import { buildCases, buildPrompt, scope } from './edit_latency.mts';

const edit = {
  request: 1000,
  finished: 9000,
  saves: [{ path: '/r/S.kt', file: 'S.kt', at: 3000 }],
  cards: [{ url: '/S-0.png?t=2', ok: true, sha: 'new', thumbSha: 'thumb' }],
  shown: [
    { url: '/S-0.png?t=1', at: 3200 },
    { url: '/S-0.png?t=2', at: 4050 },
  ],
  shas: { '/S-0.png?t=1': 'old', '/S-0.png?t=2': 'new' },
  log: [
    {
      at: 4020,
      text: 'reload [S.kt]: ok=true detect=100ms wait=5ms compile=700ms task=0ms render=200ms total=900ms saveToScreen=1010ms ',
    },
  ],
  calls: [
    { name: 'Edit', at: 2000, done: 2100, failed: false, imageShas: [] },
    { name: 'mcp__plugin_prevue_prevue__wait', at: 3100, done: 4400, failed: false, imageShas: ['thumb'] },
  ],
};
const build = {
  request: 1000,
  finished: 30000,
  saves: [
    { file: 'O.kt', path: '/r/O.kt', at: 5000 },
    { file: 'O.kt', path: '/r/O.kt', at: 12000 },
  ],
  cards: [{ url: '/O-0.png?t=3', ok: true, sha: 'c', thumbSha: 'ct' }],
  boardFile: '/r/O.kt',
  startShown: { '/D-0.png': 'd' },
  shown: [
    { url: '/O-0.png?t=1', at: 8000 },
    { url: '/O-0.png?t=2', at: 8500 },
    { url: '/O-0.png?t=3', at: 15000 },
  ],
  shas: { '/O-0.png?t=1': 'a', '/O-0.png?t=2': 'a', '/O-0.png?t=3': 'c' },
  calls: [{ name: 'mcp__plugin_prevue_prevue__show', at: 13000, done: 16000, failed: false, imageShas: ['ct'] }],
  writeStarts: [{ at: 3000, name: 'Write' }],
  log: [],
};
const sample = {
  type: 'sample',
  layer: 'script',
  tool: 'android',
  condition: 'daemon',
  kind: 'padding',
  n: 1,
  load: 1,
  request: 1000,
  save: 3000,
  finished: 9000,
  calls: [
    {
      args: ['preview', 'render', '--daemon'],
      at: 3100,
      done: 4000,
      code: 0,
      reused: true,
      gradleMs: 800,
      executed: 2,
      images: { '0': 'new' },
      trees: {},
    },
  ],
  reference: { images: ['new'], trees: ['tree'] },
  before: { images: ['old'], trees: ['old-tree'] },
};
const agent = {
  type: 'sample',
  layer: 'agent',
  tool: 'android',
  condition: 'daemon',
  kind: 'padding',
  n: 1,
  load: 1,
  request: 1000,
  save: 3000,
  finished: 9000,
  calls: [
    { name: 'Bash', at: 4000, done: 4100, failed: false, imageShas: [], tree: false },
    { name: 'Read', at: 5900, done: 6000, failed: false, imageShas: ['new'], tree: false },
  ],
  reference: { images: ['new'], trees: ['tree'] },
  before: { images: ['old'], trees: ['old-tree'] },
  commands: [
    {
      args: ['preview', 'render', '--daemon'],
      at: 3100,
      done: 4000,
      code: 0,
      reused: true,
      gradleMs: 800,
      executed: 2,
      images: { '0': 'new' },
      trees: {},
    },
  ],
};
test('agent that only got old pictures is counted without losing the display', () => {
  assert.partialDeepStrictEqual(
    measured({
      ...edit,
      calls: [{ name: 'mcp__plugin_prevue_prevue__wait', at: 3100, done: 3300, failed: false, imageShas: ['old'] }],
    }),
    { agentStale: true, requestToShown: 3050, requestToImage: null }
  );
});
test('agent time is the first new picture', () => {
  assert.partialDeepStrictEqual(
    measured({
      ...edit,
      calls: [
        { name: 'Edit', at: 2000, done: 2100, failed: false, imageShas: [] },
        { name: 'mcp__plugin_prevue_prevue__wait', at: 3100, done: 4400, failed: false, imageShas: ['thumb'] },
        { name: 'Read', at: 5000, done: 5100, failed: false, imageShas: ['new'] },
        { name: 'Read', at: 5000, done: 5100, failed: false, imageShas: ['old'] },
      ],
    }),
    {
      at: { request: 1000, firstTool: 2000, save: 3000, built: 3805, rendered: 4010, shown: 4050, agentImage: 4400 },
      agentStale: false,
    }
  );
});
test('answer that ends on a question or asks with the tool is a question', () => {
  assert.partialDeepStrictEqual(measured({ ...edit, answer: '리소스를 다시 읽을까요?\n\n- 진행' }), { asked: true });
  assert.partialDeepStrictEqual(
    measured({
      ...edit,
      calls: [
        { name: 'Edit', at: 2000, done: 2100, failed: false, imageShas: [] },
        { name: 'mcp__plugin_prevue_prevue__wait', at: 3100, done: 4400, failed: false, imageShas: ['thumb'] },
        { name: 'AskUserQuestion', at: 5000 },
      ],
    }),
    { asked: true }
  );
  assert.partialDeepStrictEqual(measured({ ...edit, answer: '바꿨습니다. 뷰어: http://127.0.0.1:8870/?lang=ko' }), {
    asked: false,
  });
});
test('body edit changes expression and picture', () => {
  assert.partialDeepStrictEqual(measured({ ...edit, kind: 'body', before: ['new'] }), { problems: ['그림이 안 바뀜'] });
});
test('calls before the skill or the first prevue tool are counted in a conversations first request', () => {
  assert.partialDeepStrictEqual(
    measured({
      ...edit,
      calls: [
        { name: 'Grep', at: 1500 },
        { name: 'Read', at: 1501 },
        { name: 'Skill', at: 1502 },
        { name: 'Edit', at: 1503 },
        { name: 'mcp__plugin_prevue_prevue__wait', at: 3100, done: 4400, failed: false, imageShas: ['thumb'] },
      ],
      kind: 'create',
    }),
    { preSkill: 2 }
  );
  assert.partialDeepStrictEqual(measured({ ...edit, kind: 'open' }), { preSkill: 1 });
  assert.partialDeepStrictEqual(
    measured({
      ...edit,
      calls: [
        { name: 'Grep', at: 1500 },
        { name: 'Read', at: 1501 },
        { name: 'Skill', at: 1502 },
        { name: 'Edit', at: 1503 },
        { name: 'mcp__plugin_prevue_prevue__wait', at: 3100, done: 4400, failed: false, imageShas: ['thumb'] },
      ],
      kind: 'text',
    }),
    { preSkill: 0 }
  );
});
test('edit needs a save and a changed picture', () => {
  assert.partialDeepStrictEqual(measured({ ...edit, saves: [], log: [], kind: 'text' }), { problems: ['저장 없음'] });
  assert.partialDeepStrictEqual(measured({ ...edit, kind: 'padding', before: ['new'] }), {
    problems: ['그림이 안 바뀜'],
  });
  assert.partialDeepStrictEqual(measured({ ...edit, kind: 'padding', before: ['old'] }), { problems: [] });
});
test('edit that never got its new picture misses the image', () => {
  assert.partialDeepStrictEqual(
    measured({ ...edit, calls: [{ name: 'Edit', at: 2000, done: 2100, failed: false, imageShas: [] }], kind: 'text' }),
    { missedImage: true }
  );
  assert.partialDeepStrictEqual(measured({ ...edit, kind: 'text' }), { missedImage: false });
  assert.partialDeepStrictEqual(
    measured({ ...edit, calls: [{ name: 'Edit', at: 2000, done: 2100, failed: false, imageShas: [] }], kind: 'open' }),
    { missedImage: false }
  );
});
test('fast path is named', () => {
  assert.partialDeepStrictEqual(
    measured({
      ...edit,
      log: [
        {
          at: 4020,
          text: 'reload [S.kt]: ok=true detect=100ms wait=5ms compile=700ms task=0ms render=200ms total=900ms saveToScreen=1010ms  literals',
        },
      ],
    }),
    { path: 'literals' }
  );
});
test('joins seven times on one clock', () => {
  assert.partialDeepStrictEqual(measured(edit), {
    at: { request: 1000, firstTool: 2000, save: 3000, built: 3805, rendered: 4010, shown: 4050, agentImage: 4400 },
    path: 'compile',
    requestToShown: 3050,
    saveToShown: 1050,
    problems: [],
  });
});
test('old picture on screen is not shown', () => {
  assert.partialDeepStrictEqual(measured({ ...edit, shown: [{ url: '/S-0.png?t=1', at: 3200 }] }), {
    requestToShown: null,
    problems: ['표시 안 됨'],
  });
});
test('picture shown before the last save does not count', () => {
  assert.partialDeepStrictEqual(
    measured({
      ...edit,
      saves: [
        { path: '/r/S.kt', file: 'S.kt', at: 3000 },
        { path: '/r/S.kt', file: 'S.kt', at: 4100 },
      ],
    }),
    { problems: ['표시 안 됨'] }
  );
});
test('request without save has no save times', () => {
  assert.partialDeepStrictEqual(measured({ ...edit, saves: [], log: [] }), {
    at: { request: 1000, firstTool: 2000, save: null, built: null, rendered: null, shown: 4050, agentImage: 4400 },
    saveToShown: null,
    requestToShown: 3050,
  });
});
test('retry is the same tool right after a failure', () => {
  assert.partialDeepStrictEqual(
    measured({
      ...edit,
      calls: [
        { name: 'show', at: 1, failed: true },
        { name: 'show', at: 2, failed: false },
        { name: 'show', at: 3 },
      ],
    }),
    { failedCalls: 1, retries: 1 }
  );
});
test('show that failed before the preview was saved counts only when creating', () => {
  assert.partialDeepStrictEqual(
    measured({
      ...edit,
      calls: [
        { name: 'mcp__plugin_prevue_prevue__show', at: 1500, done: 1600, failed: true, imageShas: [] },
        { name: 'Edit', at: 2000, done: 2100, failed: false, imageShas: [] },
        { name: 'mcp__plugin_prevue_prevue__wait', at: 3100, done: 4400, failed: false, imageShas: ['thumb'] },
      ],
      kind: 'create',
    }),
    { showBeforePreview: 1 }
  );
  assert.partialDeepStrictEqual(
    measured({
      ...edit,
      calls: [
        { name: 'mcp__plugin_prevue_prevue__show', at: 1500, done: 1600, failed: true, imageShas: [] },
        { name: 'Edit', at: 2000, done: 2100, failed: false, imageShas: [] },
        { name: 'mcp__plugin_prevue_prevue__wait', at: 3100, done: 4400, failed: false, imageShas: ['thumb'] },
      ],
      kind: 'open',
    }),
    { showBeforePreview: 0 }
  );
});
test('waits for every card', () => {
  assert.partialDeepStrictEqual(
    measured({
      ...edit,
      cards: [
        { url: '/S-0.png?t=2', ok: true, sha: 'new', thumbSha: 'thumb' },
        { url: '/T-0.png?t=2', ok: true, sha: 'other', thumbSha: null },
      ],
      shown: [
        { url: '/S-0.png?t=1', at: 3200 },
        { url: '/S-0.png?t=2', at: 4050 },
        { url: '/T-0.png?t=2', at: 4500 },
      ],
    }),
    { at: { shown: 4500 } }
  );
});
test('a repeated picture is one change linked to the save before it', () => {
  assert.deepEqual(changes(build), [
    { at: 8000, card: '/O-0.png', sha: 'a', fromSave: 0 },
    { at: 15000, card: '/O-0.png', sha: 'c', fromSave: 1 },
  ]);
});
test('edits count calls and compile failures count failed reloads', () => {
  assert.deepEqual(
    changes({
      ...build,
      calls: [
        { at: 0, name: 'Write' },
        { at: 0, name: 'Read' },
        { at: 0, name: 'Edit' },
      ],
      log: [
        { at: 0, text: 'reload [S.kt]: ok=false COMPILE error' },
        { at: 0, text: 'reload [S.kt]: ok=false RENDER' },
        { at: 0, text: 'show S.kt' },
      ],
    }),
    [
      { at: 8000, card: '/O-0.png', sha: 'a', fromSave: 0 },
      { at: 15000, card: '/O-0.png', sha: 'c', fromSave: 1 },
    ]
  );
  assert.partialDeepStrictEqual(
    progress({
      ...build,
      calls: [
        { at: 0, name: 'Write' },
        { at: 0, name: 'Read' },
        { at: 0, name: 'Edit' },
      ],
      log: [
        { at: 0, text: 'reload [S.kt]: ok=false COMPILE error' },
        { at: 0, text: 'reload [S.kt]: ok=false RENDER' },
        { at: 0, text: 'show S.kt' },
      ],
    }),
    { edits: 2, compileFailures: 1, verify: null }
  );
});
test('failures are named so they never count as fast', () => {
  assert.deepEqual(changes({ ...build, saves: [], boardFile: undefined }), [
    { at: 8000, card: '/O-0.png', sha: 'a', fromSave: null },
    { at: 15000, card: '/O-0.png', sha: 'c', fromSave: null },
  ]);
  assert.partialDeepStrictEqual(progress({ ...build, saves: [], boardFile: undefined }), { problems: ['저장 없음'] });
  assert.deepEqual(changes({ ...build, boardFile: '/r/D.kt' }), [
    { at: 8000, card: '/O-0.png', sha: 'a', fromSave: 0 },
    { at: 15000, card: '/O-0.png', sha: 'c', fromSave: 1 },
  ]);
  assert.partialDeepStrictEqual(progress({ ...build, boardFile: '/r/D.kt' }), { problems: ['대상 미표시'] });
  assert.deepEqual(changes({ ...build, error: '시간 초과' }), [
    { at: 8000, card: '/O-0.png', sha: 'a', fromSave: 0 },
    { at: 15000, card: '/O-0.png', sha: 'c', fromSave: 1 },
  ]);
  assert.partialDeepStrictEqual(progress({ ...build, error: '시간 초과' }), { problems: ['시간 초과'] });
  assert.deepEqual(changes({ ...build, scope: { applied: false, otherLines: 0 } }), [
    { at: 8000, card: '/O-0.png', sha: 'a', fromSave: 0 },
    { at: 15000, card: '/O-0.png', sha: 'c', fromSave: 1 },
  ]);
  assert.partialDeepStrictEqual(progress({ ...build, scope: { applied: false, otherLines: 0 } }), {
    problems: ['여백 미반영'],
  });
});
test('first change stall verify and done share the request clock', () => {
  assert.deepEqual(changes(build), [
    { at: 8000, card: '/O-0.png', sha: 'a', fromSave: 0 },
    { at: 15000, card: '/O-0.png', sha: 'c', fromSave: 1 },
  ]);
  assert.partialDeepStrictEqual(progress(build), {
    firstChange: 7000,
    longestStall: 7000,
    verify: 15000,
    done: 29000,
    problems: [],
    firstWrite: 2000,
    firstSave: 4000,
    lastSave: 11000,
    beforeLastEdit: 1,
  });
});
test('labels give the first picture with a name and a price', () => {
  assert.deepEqual(changes(build), [
    { at: 8000, card: '/O-0.png', sha: 'a', fromSave: 0 },
    { at: 15000, card: '/O-0.png', sha: 'c', fromSave: 1 },
  ]);
  assert.partialDeepStrictEqual(progress(build, { a: ['title'], c: ['title', 'name', 'price'] }), {
    firstContent: 14000,
  });
});
test('no change is unshown and the whole span is the stall', () => {
  assert.deepEqual(changes({ ...build, shown: [], calls: [] }), []);
  assert.partialDeepStrictEqual(progress({ ...build, shown: [], calls: [] }), {
    firstChange: null,
    longestStall: 29000,
    problems: ['표시 안 됨'],
  });
});
test('picture already on screen at the request is not a change', () => {
  assert.deepEqual(changes({ ...build, startShown: { '/O-0.png': 'a' } }), [
    { at: 15000, card: '/O-0.png', sha: 'c', fromSave: 1 },
  ]);
});
test('progressive requires a successful complete response for the target board', () => {
  assert.deepEqual(
    [
      ...boardCompletions(
        [
          [
            16000,
            {
              type: 'user',
              message: {
                content: [
                  {
                    type: 'tool_result',
                    content: '{"exitCode": 1, "file": "/r/O.kt", "rendered": true, "fresh": false}',
                  },
                ],
              },
            },
          ],
          [
            17000,
            {
              type: 'user',
              message: { content: [{ type: 'tool_result', content: '{"exitCode": 0, "file": "/r/X.kt"}' }] },
            },
          ],
          [
            18000,
            {
              type: 'user',
              message: { content: [{ type: 'tool_result', content: '{"exitCode": 1, "file": "/r/O.kt"}' }] },
            },
          ],
          [
            19000,
            {
              type: 'user',
              message: { content: [{ type: 'tool_result', content: '{"exitCode": 0, "file": "/r/O.kt"}' }] },
            },
          ],
        ],
        '/r/O.kt'
      ),
    ],
    [19000]
  );
  assert.deepEqual(changes(build), [
    { at: 8000, card: '/O-0.png', sha: 'a', fromSave: 0 },
    { at: 15000, card: '/O-0.png', sha: 'c', fromSave: 1 },
  ]);
  assert.partialDeepStrictEqual(progress(build, {}, new Set([19000])), { verify: null });
  assert.deepEqual(
    changes({
      ...build,
      calls: [{ name: 'mcp__plugin_prevue_prevue__show', at: 13000, done: 19000, failed: false, imageShas: [] }],
    }),
    [
      { at: 8000, card: '/O-0.png', sha: 'a', fromSave: 0 },
      { at: 15000, card: '/O-0.png', sha: 'c', fromSave: 1 },
    ]
  );
  assert.partialDeepStrictEqual(
    progress(
      {
        ...build,
        calls: [{ name: 'mcp__plugin_prevue_prevue__show', at: 13000, done: 19000, failed: false, imageShas: [] }],
      },
      {},
      new Set([19000])
    ),
    { verify: 18000 }
  );
});
test('same pixels in new bytes are not a change', () => {
  assert.deepEqual(changes({ ...build, pixels: { '/O-0.png?t=1': 'p', '/O-0.png?t=2': 'p', '/O-0.png?t=3': 'p' } }), [
    { at: 8000, card: '/O-0.png', sha: 'a', fromSave: 0 },
  ]);
});
test('screen opened before anything was saved is not work', () => {
  assert.deepEqual(
    changes({
      ...build,
      shown: [
        { url: '/T-0.png?t=1', at: 2000 },
        { url: '/O-0.png?t=1', at: 8000 },
        { url: '/O-0.png?t=2', at: 8500 },
        { url: '/O-0.png?t=3', at: 15000 },
      ],
      shas: { '/O-0.png?t=1': 'a', '/O-0.png?t=2': 'a', '/O-0.png?t=3': 'c', '/T-0.png?t=1': 't' },
    }),
    [
      { at: 2000, card: '/T-0.png', sha: 't', fromSave: null },
      { at: 8000, card: '/O-0.png', sha: 'a', fromSave: 0 },
      { at: 15000, card: '/O-0.png', sha: 'c', fromSave: 1 },
    ]
  );
  assert.partialDeepStrictEqual(
    progress({
      ...build,
      shown: [
        { url: '/T-0.png?t=1', at: 2000 },
        { url: '/O-0.png?t=1', at: 8000 },
        { url: '/O-0.png?t=2', at: 8500 },
        { url: '/O-0.png?t=3', at: 15000 },
      ],
      shas: { '/O-0.png?t=1': 'a', '/O-0.png?t=2': 'a', '/O-0.png?t=3': 'c', '/T-0.png?t=1': 't' },
    }),
    { firstChange: 7000, changes: 2 }
  );
});
test('streamed tool starts mark when writing began', () => {
  assert.deepEqual(
    streamedWrites([
      [
        1,
        {
          type: 'stream_event',
          event: { type: 'content_block_start', content_block: { type: 'tool_use', name: 'Write' } },
        },
      ],
      [
        2,
        {
          type: 'stream_event',
          event: { type: 'content_block_start', content_block: { type: 'tool_use', name: 'Read' } },
        },
      ],
      [3, { type: 'assistant', message: { content: [] } }],
    ]),
    [{ at: 1, name: 'Write' }]
  );
});
test('time spent waiting for the reply is not a stall', () => {
  assert.deepEqual(changes({ ...build, shown: [], calls: [], firstResult: 10000, replied: 20000 }), []);
  assert.partialDeepStrictEqual(progress({ ...build, shown: [], calls: [], firstResult: 10000, replied: 20000 }), {
    longestStall: 19000,
    asked: true,
  });
});
test('verification is a check after the last save', () => {
  assert.deepEqual(
    changes({
      ...build,
      calls: [{ name: 'mcp__plugin_prevue_prevue__show', at: 1500, done: 2500, failed: false, imageShas: ['ct'] }],
    }),
    [
      { at: 8000, card: '/O-0.png', sha: 'a', fromSave: 0 },
      { at: 15000, card: '/O-0.png', sha: 'c', fromSave: 1 },
    ]
  );
  assert.partialDeepStrictEqual(
    progress({
      ...build,
      calls: [{ name: 'mcp__plugin_prevue_prevue__show', at: 1500, done: 2500, failed: false, imageShas: ['ct'] }],
    }),
    { verify: null }
  );
  assert.deepEqual(
    changes({
      ...build,
      calls: [
        { name: 'mcp__plugin_prevue_prevue__show', at: 1500, done: 2500, failed: false, imageShas: ['ct'] },
        { name: 'mcp__plugin_prevue_prevue__wait', at: 17000, done: 18000, failed: false, imageShas: [] },
      ],
    }),
    [
      { at: 8000, card: '/O-0.png', sha: 'a', fromSave: 0 },
      { at: 15000, card: '/O-0.png', sha: 'c', fromSave: 1 },
    ]
  );
  assert.partialDeepStrictEqual(
    progress({
      ...build,
      calls: [
        { name: 'mcp__plugin_prevue_prevue__show', at: 1500, done: 2500, failed: false, imageShas: ['ct'] },
        { name: 'mcp__plugin_prevue_prevue__wait', at: 17000, done: 18000, failed: false, imageShas: [] },
      ],
    }),
    { verify: 17000 }
  );
});
test('calls take picture bytes and failures', () => {
  assert.deepEqual(
    callsOf(
      [
        [0, { type: 'system', message: 'text' }],
        [
          1,
          {
            type: 'assistant',
            message: {
              content: [
                { type: 'tool_use', id: 'a', name: 'show', input: {} },
                { type: 'tool_use', id: 'b', name: 'Read', input: {} },
                { type: 'tool_use', id: 'c', name: 'show', input: {} },
              ],
            },
          },
        ],
        [
          2,
          {
            type: 'user',
            message: {
              content: [
                { type: 'tool_result', tool_use_id: 'a', content: [{ type: 'text', text: '{"exitCode": 1}' }] },
              ],
            },
          },
        ],
        [
          3,
          {
            type: 'user',
            message: {
              content: [
                { type: 'tool_result', tool_use_id: 'b', content: [{ type: 'image', source: { data: 'cG5n' } }] },
              ],
            },
          },
        ],
        [
          4,
          {
            type: 'user',
            message: {
              content: [
                { type: 'tool_result', tool_use_id: 'c', content: [{ type: 'image', source: { data: 'cG5n' } }] },
              ],
            },
          },
        ],
      ],
      { b: 'file' }
    ),
    [
      { name: 'show', at: 1, done: 2, failed: true, imageShas: [] },
      { name: 'Read', at: 1, done: 3, failed: false, imageShas: ['file'] },
      {
        name: 'show',
        at: 1,
        done: 4,
        failed: false,
        imageShas: ['8f8cbb7dcf46e0bc7d53265749a6c17d116093a6ba95e442764060c76fd4a86c'],
      },
    ]
  );
});
test('agent counts from reading the picture not from drawing it', () => {
  assert.partialDeepStrictEqual(judged(agent), {
    requestToResult: 5000,
    saveToResult: 3000,
    evidence: 'image',
    problems: [],
    kinds: ['image'],
  });
});
test('agent picture read before the last save does not count', () => {
  assert.partialDeepStrictEqual(
    judged({
      ...agent,
      save: 5500,
      calls: [{ name: 'Read', at: 4900, done: 5000, failed: false, imageShas: ['new'], tree: false }],
    }),
    { requestToResult: null, saveToResult: null, evidence: null, problems: ['새 결과를 못 받음'], kinds: [] }
  );
});
test('agent tree is fresh only when the last drawn tree is', () => {
  assert.partialDeepStrictEqual(
    judged({
      ...agent,
      calls: [{ name: 'Bash', at: 4900, done: 5000, failed: false, imageShas: [], tree: true }],
      commands: [
        {
          args: ['preview', 'render', '--daemon'],
          at: 3100,
          done: 4000,
          code: 0,
          reused: true,
          gradleMs: 800,
          executed: 2,
          images: {},
          trees: { '0': 'tree' },
        },
      ],
    }),
    { requestToResult: 4000, saveToResult: 2000, evidence: 'tree', problems: [], kinds: ['tree'] }
  );
  assert.partialDeepStrictEqual(
    judged({
      ...agent,
      calls: [{ name: 'Bash', at: 4900, done: 5000, failed: false, imageShas: [], tree: true }],
      commands: [
        {
          args: ['preview', 'render', '--daemon'],
          at: 3100,
          done: 4000,
          code: 0,
          reused: true,
          gradleMs: 800,
          executed: 2,
          images: {},
          trees: { '0': 'old-tree' },
        },
      ],
    }),
    { requestToResult: null, saveToResult: null, evidence: null, problems: ['옛 결과를 받음'], kinds: [] }
  );
  assert.partialDeepStrictEqual(
    judged({
      ...agent,
      calls: [{ name: 'Bash', at: 4900, done: 5000, failed: false, imageShas: [], tree: true }],
      commands: [
        {
          args: ['preview', 'render', '--daemon'],
          at: 2000,
          done: 2900,
          code: 0,
          reused: true,
          gradleMs: 800,
          executed: 2,
          images: {},
          trees: { '0': 'tree' },
        },
      ],
    }),
    { requestToResult: null, saveToResult: null, evidence: null, problems: ['옛 결과를 받음'], kinds: [] }
  );
  assert.partialDeepStrictEqual(
    judged({
      ...agent,
      calls: [{ name: 'Bash', at: 4900, done: 5000, failed: false, imageShas: [], tree: true }],
      commands: [],
    }),
    { requestToResult: null, saveToResult: null, evidence: null, problems: ['옛 결과를 받음'], kinds: [] }
  );
});
test('earlier of picture and tree wins and both are kept', () => {
  assert.partialDeepStrictEqual(
    judged({
      ...agent,
      calls: [
        { name: 'Bash', at: 4900, done: 5000, failed: false, imageShas: [], tree: true },
        { name: 'Read', at: 5900, done: 6000, failed: false, imageShas: ['new'], tree: false },
      ],
      commands: [
        {
          args: ['preview', 'render', '--daemon'],
          at: 3100,
          done: 4000,
          code: 0,
          reused: true,
          gradleMs: 800,
          executed: 2,
          images: { '0': 'new' },
          trees: { '0': 'tree' },
        },
      ],
    }),
    { requestToResult: 4000, saveToResult: 2000, evidence: 'tree', problems: [], kinds: ['image', 'tree'] }
  );
});
test('edit named by a spec must change the picture too', () => {
  assert.partialDeepStrictEqual(judged({ ...sample, kind: 'spacing', before: { images: ['new'], trees: [] } }), {
    requestToResult: null,
    saveToResult: null,
    evidence: 'image',
    problems: ['그림이 안 바뀜'],
    kinds: ['image'],
  });
});
test('edit that changes nothing is a problem', () => {
  assert.partialDeepStrictEqual(judged({ ...sample, before: { images: ['new'], trees: ['tree'] } }), {
    requestToResult: null,
    saveToResult: null,
    evidence: 'image',
    problems: ['그림이 안 바뀜'],
    kinds: ['image'],
  });
});
test('failed command is no result', () => {
  assert.partialDeepStrictEqual(
    judged({
      ...sample,
      calls: [
        {
          args: ['preview', 'render', '--daemon'],
          at: 3100,
          done: 4000,
          code: 0,
          reused: true,
          gradleMs: 800,
          executed: 2,
          images: { '0': 'new' },
          trees: {},
        },
        {
          args: ['preview', 'render', '--daemon'],
          at: 3100,
          done: 4000,
          code: 1,
          reused: true,
          gradleMs: 800,
          executed: 2,
          images: { '0': 'new' },
          trees: {},
        },
      ],
    }),
    { requestToResult: null, saveToResult: null, evidence: null, problems: ['새 결과를 못 받음'], kinds: [] }
  );
});
test('old picture is a problem and has no time', () => {
  assert.partialDeepStrictEqual(
    judged({
      ...sample,
      calls: [
        {
          args: ['preview', 'render', '--daemon'],
          at: 3100,
          done: 4000,
          code: 0,
          reused: true,
          gradleMs: 800,
          executed: 2,
          images: { '0': 'old' },
          trees: {},
        },
      ],
    }),
    { requestToResult: null, saveToResult: null, evidence: null, problems: ['옛 결과를 받음'], kinds: [] }
  );
});
test('old tree file read after drawing a new one is old', () => {
  assert.partialDeepStrictEqual(
    judged({
      ...agent,
      calls: [
        { name: 'Bash', at: 4900, done: 5000, failed: false, imageShas: [], tree: true, input: 'jq . /a/t.json' },
      ],
      commands: [
        {
          args: ['preview', 'render', '--daemon'],
          at: 1100,
          done: 2000,
          code: 0,
          reused: true,
          gradleMs: 800,
          executed: 2,
          images: {},
          trees: { '/a/t.json': 'old-tree' },
        },
        {
          args: ['preview', 'render', '--daemon'],
          at: 3100,
          done: 4000,
          code: 0,
          reused: true,
          gradleMs: 800,
          executed: 2,
          images: {},
          trees: { '/b/t.json': 'tree' },
        },
      ],
    }),
    { requestToResult: null, saveToResult: null, evidence: null, problems: ['옛 결과를 받음'], kinds: [] }
  );
  assert.partialDeepStrictEqual(
    judged({
      ...agent,
      calls: [
        { name: 'Bash', at: 4900, done: 5000, failed: false, imageShas: [], tree: true, input: 'jq . /b/t.json' },
      ],
      commands: [
        {
          args: ['preview', 'render', '--daemon'],
          at: 1100,
          done: 2000,
          code: 0,
          reused: true,
          gradleMs: 800,
          executed: 2,
          images: {},
          trees: { '/a/t.json': 'old-tree' },
        },
        {
          args: ['preview', 'render', '--daemon'],
          at: 3100,
          done: 4000,
          code: 0,
          reused: true,
          gradleMs: 800,
          executed: 2,
          images: {},
          trees: { '/b/t.json': 'tree' },
        },
      ],
    }),
    { requestToResult: 4000, saveToResult: 2000, evidence: 'tree', problems: [], kinds: ['tree'] }
  );
});
test('old tree is a problem', () => {
  assert.partialDeepStrictEqual(
    judged({
      ...sample,
      calls: [
        {
          args: ['preview', 'render', '--daemon'],
          at: 3100,
          done: 4000,
          code: 0,
          reused: true,
          gradleMs: 800,
          executed: 2,
          images: {},
          trees: { '0': 'old-tree' },
        },
      ],
    }),
    { requestToResult: null, saveToResult: null, evidence: null, problems: ['옛 결과를 받음'], kinds: [] }
  );
  assert.partialDeepStrictEqual(
    judged({
      ...sample,
      calls: [
        {
          args: ['preview', 'render', '--daemon'],
          at: 3100,
          done: 4000,
          code: 0,
          reused: true,
          gradleMs: 800,
          executed: 2,
          images: {},
          trees: { '0': 'tree' },
        },
      ],
    }),
    { requestToResult: 3000, saveToResult: 1000, evidence: 'tree', problems: [], kinds: ['tree'] }
  );
});
test('one old card among new ones is a problem', () => {
  assert.partialDeepStrictEqual(
    judged({
      ...sample,
      calls: [
        {
          args: ['preview', 'render', '--daemon'],
          at: 3100,
          done: 4000,
          code: 0,
          reused: true,
          gradleMs: 800,
          executed: 2,
          images: { '0': 'new', '1': 'old' },
          trees: {},
        },
      ],
    }),
    { requestToResult: null, saveToResult: null, evidence: null, problems: ['옛 결과를 받음'], kinds: [] }
  );
});
test('sample that slept is a problem', () => {
  assert.partialDeepStrictEqual(judged({ ...sample, sleptMs: 300000 }), {
    requestToResult: null,
    saveToResult: null,
    evidence: 'image',
    problems: ['재는 동안 잠듦'],
    kinds: ['image'],
  });
});
test('script ends when the command hands over the new result', () => {
  assert.partialDeepStrictEqual(judged(sample), {
    requestToResult: 3000,
    saveToResult: 1000,
    evidence: 'image',
    problems: [],
    kinds: ['image'],
  });
});
test('gradle tasks that ran', () => {
  assert.deepEqual(
    buildLog(
      '> Task :a:compile\n> Task :a:up UP-TO-DATE\n> Task :a:none NO-SOURCE\n> Task :a:cached FROM-CACHE\n\nBUILD SUCCESSFUL in 1s\n59 actionable tasks: 2 executed, 1 from cache, 56 up-to-date\n'
    ),
    { gradleMs: null, executed: 2, tasks: 59, ran: [':a:compile', ':a:cached'], ok: true }
  );
});
test('gradle time units', () => {
  assert.deepEqual(buildLog('Gradle build (:a:b) completed in 936ms'), {
    gradleMs: 936.0,
    executed: null,
    tasks: null,
    ran: [],
    ok: false,
  });
  assert.deepEqual(buildLog('Gradle build (:a:b) completed in 1.26s'), {
    gradleMs: 1260.0,
    executed: null,
    tasks: null,
    ran: [],
    ok: false,
  });
  assert.deepEqual(buildLog('Gradle build (:a:b) completed in 2m 5s'), {
    gradleMs: 125000.0,
    executed: null,
    tasks: null,
    ran: [],
    ok: false,
  });
  assert.deepEqual(buildLog('Gradle build (:a:b) completed in 1h 1m 1s'), {
    gradleMs: 3661000.0,
    executed: null,
    tasks: null,
    ran: [],
    ok: false,
  });
});
test('reading a tree is not the same as drawing it', () => {
  assert.deepEqual(
    readsTree(
      'Bash',
      '{"command": "android preview render :a --component-tree --format=json"}',
      '{"results": [{"componentTreePath": "/o/a.json"}]}'
    ),
    false
  );
  assert.deepEqual(readsTree('Bash', '{"command": "jq .components /o/a.json"}', '[1]'), true);
  assert.deepEqual(readsTree('Bash', '{"command": "ls /o/*.json"}', '/o/a.json'), false);
  assert.deepEqual(
    readsTree('Bash', '{"command": "cat /o/list.json"}', '{"results": [{"componentTreePath": "/o/a.json"}]}'),
    false
  );
  assert.deepEqual(
    readsTree(
      'Bash',
      '{"command": "android preview render :a --component-tree --format=json | jq -r .results[].imagePath"}',
      '/o/a.png'
    ),
    false
  );
  assert.deepEqual(readsTree('Bash', '{"command": "grep -n Text /o/a.json"}', '"name": "Text"'), true);
  assert.deepEqual(readsTree('Read', '{"file_path": "/o/a.json"}', '1\t"sourceLocation": {'), true);
  assert.deepEqual(readsTree('Read', '{"file_path": "/o/Screen.kt"}', 'fun A()'), false);
});
test('summary separates clients and counts memory on failed turns', () => {
  const rows = [900, 1000, 1100, 1400].map((rssMb, i) => ({
    layer: 'script',
    kind: 'text',
    ...measured({ ...edit, memory: { rssMb, heapUsedMb: rssMb / 2 }, shown: i === 3 ? [] : edit.shown }),
  }));
  const [cli, sdk] = summary([...rows, { ...rows[0], client: 'sdk-subprocess' }]);
  assert.deepEqual([cli.layer, sdk.layer], ['script · cli', 'script · sdk-subprocess']);
  assert.deepEqual([cli.n, cli.problems, sdk.n], [4, 1, 1]);
  for (const key of ['requestToShown', 'saveToShown', 'requestToImage', 'requestToDone']) assert.equal(cli[key].n, 3);
  assert.deepEqual(cli.rssMb, { n: 4, median: 1050, max: 1400 });
  assert.deepEqual(cli.heapMb, { n: 4, median: 525, max: 700 });
  assert.deepEqual([sample, agent].map(layerName), ['script', 'agent']);
});
test('preview and padding edits preserve unrelated code', (t) => {
  const source = 'import androidx.compose.ui.unit.dp\n' + padding(24) + '\nval x = 1\n';
  assert.equal(bodyEdit(source, 24), withPreview(source));
  assert.match(bodyEdit(source, 40), /top = \(24 \+ 16\).dp/);
  const text = '@Preview\n@Composable\nfun A() = T { }\n\n@Preview\n@Composable\nfun B() = T { }\n';
  assert.equal(withoutPreviews(text, ['A']), '\n@Preview\n@Composable\nfun B() = T { }\n');
  assert.throws(() => withoutPreviews(text, ['X']));
  const dir = mkdtempSync(join(tmpdir(), 'screen-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'Some.kt');
  writeFileSync(file, text);
  assert.deepEqual(previewsIn(file), [
    'com.example.pearl.feature.pearl.SomeKt.A',
    'com.example.pearl.feature.pearl.SomeKt.B',
  ]);
  const check = (value: string) => {
    writeFileSync(file, value);
    return scope(source, file);
  };
  assert.deepEqual(check(withPreview(source, 40)), { applied: true, otherLines: 0 });
  assert.deepEqual(check(withPreview(source, 40).replace('val x = 1', 'val x = 2')), { applied: true, otherLines: 2 });
  assert.equal(check(withPreview(source)).applied, false);
});
test('isolated runtime uses regular project records', () => {
  const env = childEnv();
  assert.equal(env.PREVUE_HOME, join(work, 'home'));
  assert.notEqual(env.PREVUE_HOME, join(homedir(), '.prevue'));
  assert.ok(!('PREVUE_PORT' in env));
  assert.ok(+env.PREVUE_PORT_BASE >= 8891);
  assert.equal(projects, join(homedir(), '.prevue/projects'));
});
test('build prompts and complete progressive pairs', () => {
  const prompt = buildPrompt('order');
  assert.ok(Array.isArray(prompt));
  assert.deepEqual(
    prompt.map((b) => b.type),
    ['image', 'text']
  );
  assert.equal(typeof buildPrompt('padding'), 'string');
  for (const [n, on, expected] of [
    [1, false, ['', '']],
    [1, true, ['A', 'B', 'A', 'B']],
    [2, true, ['B', 'A', 'B', 'A']],
  ] as const)
    assert.deepEqual(
      buildCases(['order', 'padding'], n, on).map((r) => r.condition),
      expected
    );
  const entry = (kind: string, n: number, record = 'one', failed = false) => ({
    row: { kind, n, record },
    got: { problems: failed ? ['failed'] : [] },
  });
  const good = [entry('order-B', 2), entry('order-A', 2)];
  assert.deepEqual(
    paired([
      entry('order-A', 1),
      entry('order-B', 1, 'two'),
      entry('coupon-B', 1),
      entry('coupon-A', 2),
      entry('coupon-B', 2, 'one', true),
      ...good,
    ]),
    { accepted: good, excluded: 4 }
  );
  const plain = [entry('order', 1)];
  assert.deepEqual(paired(plain), { accepted: plain, excluded: 0 });
  const delta = (output_tokens: number) => ({
    type: 'stream_event',
    event: { type: 'message_delta', usage: { input_tokens: 1, cache_read_input_tokens: 10, output_tokens } },
  });
  assert.deepEqual(
    usage([
      [0, delta(5)],
      [1, { type: 'result', total_cost_usd: 0.2 }],
      [2, delta(7)],
      [3, { type: 'result', total_cost_usd: 0.5 }],
    ]),
    { tokens: 34, outputTokens: 12, cost: 0.5 }
  );
});
test('Android output paths can contain spaces and tree digests preserve array order', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'android-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const image = join(dir, 'S_음료 상세_0.png'),
    tree = join(dir, 'S_음료 상세_0.json');
  writeFileSync(image, 'png');
  writeFileSync(tree, '{}');
  const json = JSON.stringify({ results: [{ imagePath: image, componentTreePath: tree }] }, null, 2);
  for (const text of [json, 'Build log: /x/b.log\n' + image + '\n' + tree]) {
    const { images, trees } = outputs(text, 0);
    assert.deepEqual(Object.keys(images), [image]);
    assert.deepEqual(Object.keys(trees), [tree]);
  }
  assert.deepEqual(outputs(json, 1e14), { images: {}, trees: {} });
  const hashes = ['{"a":1,"b":[1,2]}', '{"b":[1,2],"a":1}', '{"a":1,"b":[2,1]}'].map((s) => {
    writeFileSync(tree, s);
    return outputs(tree, 0).trees[tree];
  });
  assert.equal(hashes[0], hashes[1]);
  assert.notEqual(hashes[0], hashes[2]);
});
test('borrowed file restores exact bytes and refuses concurrent edits', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'borrow-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'code.kt');
  writeFileSync(path, 'a = 1\r\nb = 2\r\n');
  const file = new Borrowed(path, dir);
  file.put(edited(file.origin, ['1', '9']));
  assert.equal(readFileSync(path, 'utf8'), 'a = 9\r\nb = 2\r\n');
  file.restore();
  for (const p of [path, file.backup]) assert.deepEqual(readFileSync(p), file.origin);
  writeFileSync(path, 'mine');
  assert.throws(() => file.put(Buffer.from('tool')));
  assert.throws(() => file.restore());
  assert.equal(readFileSync(path, 'utf8'), 'mine');
  const added = stringsWith(size('Size'), 'Size', 'fresh');
  assert.ok(added.includes(size('Size')));
  assert.ok(added.includes('<string name="fresh">Cup size</string>'));
});
test('Prevue agent is judged on result freshness, sleep and render errors', () => {
  const raw = { ...edit, before: ['old'], cost: 1 };
  const row = { raw, kind: 'text', n: 1, load: 1, at: { shown: 4050 } };
  assert.partialDeepStrictEqual(judged(prevueRow(row)), { requestToResult: 3400, saveToShown: 1050, problems: [] });
  assert.deepEqual(judged(prevueRow({ ...row, sleptMs: 5000 })).problems, ['재는 동안 잠듦']);
  assert.deepEqual(
    judged(prevueRow({ ...row, raw: { ...raw, cards: [...raw.cards, { ok: false, sha: null }] } })).problems,
    ['렌더 실패']
  );
});
test('Android comparison defaults to a separate Prevue copy and respects overrides', async () => {
  const { workspace } = await import('./edit-latency/runtime.mts');
  assert.equal(workspace('tools/edit_latency.mts'), join(homedir(), '.cache/prevue-edit-latency'));
  assert.equal(workspace('tools/android_cli_latency.mts'), join(homedir(), '.cache/prevue-compare-latency'));
  assert.equal(workspace('tools/android_cli_latency.mts', '/tmp/run'), '/tmp/run');
});
