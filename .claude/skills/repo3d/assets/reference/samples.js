/* Five fictional repositories: one per archetype, and a dense monorepo that stresses the wiring. Every style pack renders all of them from the
   same data: the template never changes, only this payload does. Shape follows repo_map schema v2
   (authored `layers`, eight repo-agnostic `role`s). Paths and line numbers are illustrative. */
(function () {
  'use strict';
  var S = window.Repo3D.samples;

  S.push({
    key: 'saas', short: 'Web SaaS',
    repo: {
      name: 'harbor', archetype: 'Service system',
      tagline: 'Freight tracking for mid-size shippers',
      purpose: 'A monorepo for a multi-tenant SaaS: two clients talk to a gateway, which fans out to tracking, billing and notification services over gRPC. Carrier feeds arrive through a batch ingest job.',
      revision: 'a41c9e2',
      stats: { files: 1704, loc: 212000, languages: [['TypeScript', 46], ['Go', 38], ['SQL', 9], ['Protobuf', 7]] }
    },
    layers: [
      { id: 'experience', label: 'Experience', hint: 'What people touch' },
      { id: 'services', label: 'Services', hint: 'Long-running processes' },
      { id: 'domain', label: 'Domain', hint: 'Shared rules and contracts' },
      { id: 'data', label: 'Data', hint: 'State at rest and batch jobs' }
    ],
    nodes: [
      { id: 'web', label: 'Web app', role: 'interface', layer: 'experience', summary: 'React dashboard: live shipment map, exception inbox, invoices.', paths: ['apps/web'], stats: { files: 412, loc: 51000 }, entry_points: [{ path: 'apps/web/src/main.tsx', line: 14, label: 'SPA bootstrap' }], key_files: ['apps/web/src/routes.tsx', 'apps/web/src/api/client.gen.ts'], children: ['Shipment map', 'Inbox', 'Invoices'] },
      { id: 'mobile', label: 'Driver app', role: 'interface', layer: 'experience', summary: 'React Native app drivers use to confirm pickups and deliveries.', paths: ['apps/mobile'], stats: { files: 268, loc: 30500 }, entry_points: [{ path: 'apps/mobile/index.js', line: 3, label: 'App registry' }], key_files: ['apps/mobile/src/sync/queue.ts'] },
      { id: 'ctl', label: 'harborctl', role: 'tooling', layer: 'experience', summary: 'Operator CLI: tenant setup, backfills, feature flags.', paths: ['tools/harborctl'], stats: { files: 37, loc: 4200 }, entry_points: [{ path: 'tools/harborctl/main.go', line: 21, label: 'CLI root' }] },
      { id: 'gateway', label: 'API gateway', role: 'service', layer: 'services', summary: 'Terminates REST and SSE, authenticates tenants, routes to internal gRPC.', paths: ['services/gateway'], stats: { files: 96, loc: 12800 }, entry_points: [{ path: 'services/gateway/cmd/server/main.go', line: 42, label: 'HTTP server' }], key_files: ['services/gateway/internal/routes/routes.go'] },
      { id: 'tracking', label: 'Tracking', role: 'service', layer: 'services', summary: 'Owns shipments and legs; turns raw pings into ETAs and exceptions.', paths: ['services/tracking'], stats: { files: 184, loc: 27400 }, entry_points: [{ path: 'services/tracking/cmd/trackingd/main.go', line: 30, label: 'gRPC server' }], key_files: ['services/tracking/internal/eta/model.go'], children: ['ETA model', 'Geofencing', 'Exceptions'] },
      { id: 'billing', label: 'Billing', role: 'service', layer: 'services', summary: 'Usage metering, invoices and payment reconciliation.', paths: ['services/billing'], stats: { files: 121, loc: 16900 }, entry_points: [{ path: 'services/billing/cmd/billingd/main.go', line: 28, label: 'gRPC server' }] },
      { id: 'notifier', label: 'Notifier', role: 'service', layer: 'services', summary: 'Consumes shipment events and sends email, SMS and push.', paths: ['services/notifier'], stats: { files: 58, loc: 6100 }, entry_points: [{ path: 'services/notifier/cmd/worker/main.go', line: 19, label: 'Queue worker' }] },
      { id: 'core', label: 'Core domain', role: 'library', layer: 'domain', summary: 'Shipment state machine, units, tenancy rules. No I/O.', paths: ['packages/core'], stats: { files: 233, loc: 31200 }, key_files: ['packages/core/shipment/state.go', 'packages/core/tenant/policy.go'] },
      { id: 'schema', label: 'API schema', role: 'contract', layer: 'domain', summary: 'Protobuf definitions; Go servers and the TypeScript client are generated from here.', paths: ['proto'], stats: { files: 64, loc: 5300 }, key_files: ['proto/harbor/tracking/v1/tracking.proto'] },
      { id: 'ingest', label: 'Carrier ingest', role: 'pipeline', layer: 'data', summary: 'Hourly batch: pulls AIS and EDI feeds, normalises, writes raw pings.', paths: ['jobs/ingest'], stats: { files: 77, loc: 9800 }, entry_points: [{ path: 'jobs/ingest/cmd/ingest/main.go', line: 25, label: 'Cron job' }] },
      { id: 'ledger', label: 'Ledger DB', role: 'storage', layer: 'data', summary: 'Postgres schema and migrations for shipments, pings, invoices.', paths: ['db/migrations'], stats: { files: 142, loc: 8900 }, key_files: ['db/migrations/0001_init.sql'] },
      { id: 'geocache', label: 'Position cache', role: 'storage', layer: 'data', summary: 'Redis keys for last-known position per shipment.', paths: ['services/tracking/internal/cache'], stats: { files: 12, loc: 900 } }
    ],
    externals: [
      { id: 'payments', label: 'Payments API', role: 'service', summary: 'Card charges and webhooks.' },
      { id: 'carriers', label: 'Carrier feeds', role: 'pipeline', summary: 'AIS positions and EDI 214 status messages.' },
      { id: 'push', label: 'Push & email', role: 'service', summary: 'Delivery providers for notifications.' }
    ],
    edges: [
      { from: 'web', to: 'gateway', kind: 'call', label: 'REST + SSE', evidence: { path: 'apps/web/src/api/client.gen.ts', line: 88 } },
      { from: 'mobile', to: 'gateway', kind: 'call', label: 'REST', evidence: { path: 'apps/mobile/src/sync/queue.ts', line: 41 } },
      { from: 'ctl', to: 'gateway', kind: 'call', label: 'Admin RPC', evidence: { path: 'tools/harborctl/client.go', line: 17 } },
      { from: 'gateway', to: 'tracking', kind: 'call', label: 'gRPC', evidence: { path: 'services/gateway/internal/routes/routes.go', line: 63 } },
      { from: 'gateway', to: 'billing', kind: 'call', label: 'gRPC', evidence: { path: 'services/gateway/internal/routes/routes.go', line: 97 } },
      { from: 'tracking', to: 'notifier', kind: 'data', label: 'shipment.events', evidence: { path: 'services/tracking/internal/events/publish.go', line: 34 } },
      { from: 'tracking', to: 'ledger', kind: 'data', label: 'shipments, legs', evidence: { path: 'services/tracking/internal/store/pg.go', line: 52 } },
      { from: 'tracking', to: 'geocache', kind: 'data', label: 'last position', evidence: { path: 'services/tracking/internal/cache/redis.go', line: 20 } },
      { from: 'billing', to: 'ledger', kind: 'data', label: 'invoices', evidence: { path: 'services/billing/internal/store/pg.go', line: 44 } },
      { from: 'ingest', to: 'ledger', kind: 'data', label: 'raw_pings', evidence: { path: 'jobs/ingest/internal/sink/pg.go', line: 31 } },
      { from: 'carriers', to: 'ingest', kind: 'data', label: 'AIS / EDI', evidence: { path: 'jobs/ingest/internal/source/ais.go', line: 58 } },
      { from: 'billing', to: 'payments', kind: 'call', label: 'charges', evidence: { path: 'services/billing/internal/psp/client.go', line: 26 } },
      { from: 'notifier', to: 'push', kind: 'call', label: 'send', evidence: { path: 'services/notifier/internal/send/push.go', line: 39 } },
      { from: 'tracking', to: 'core', kind: 'static', weight: 41 },
      { from: 'billing', to: 'core', kind: 'static', weight: 18 },
      { from: 'ingest', to: 'core', kind: 'static', weight: 9 },
      { from: 'gateway', to: 'schema', kind: 'static', weight: 22 },
      { from: 'web', to: 'schema', kind: 'static', weight: 12 }
    ],
    tours: [{
      title: 'A ping becomes a notification',
      steps: [
        { title: 'Feeds arrive in batches', body: 'Carrier ingest pulls AIS and EDI feeds every hour and writes raw pings to the ledger. Nothing downstream calls the carriers directly.', focus: ['carriers', 'ingest', 'ledger'] },
        { title: 'Tracking owns the truth', body: 'Tracking reads pings, applies the shipment state machine from Core domain, and stores legs and ETAs.', focus: ['tracking', 'core', 'ledger', 'geocache'] },
        { title: 'Events fan out', body: 'Every state change is published as shipment.events. Notifier is the only consumer today.', focus: ['tracking', 'notifier', 'push'] },
        { title: 'Clients go through one door', body: 'Web, the driver app and harborctl all talk to the gateway. Generated clients come from API schema.', focus: ['web', 'mobile', 'ctl', 'gateway', 'schema'] }
      ]
    }]
  });

  S.push({
    key: 'compiler', short: 'Compiler',
    repo: {
      name: 'quill', archetype: 'Language toolchain',
      tagline: 'A small systems language and its compiler',
      purpose: 'Source text flows one way: parse, check, lower to QIR, optimise, emit. Three drivers share that pipeline: the batch compiler, a language server and a browser playground.',
      revision: '7be02d4',
      stats: { files: 938, loc: 143000, languages: [['Rust', 81], ['Quill', 14], ['TypeScript', 5]] }
    },
    layers: [
      { id: 'drivers', label: 'Drivers', hint: 'Ways to run the compiler' },
      { id: 'front', label: 'Front end', hint: 'Text to typed tree' },
      { id: 'middle', label: 'Middle end', hint: 'IR and optimisation' },
      { id: 'back', label: 'Back end', hint: 'IR to machine code' },
      { id: 'runtime', label: 'Runtime', hint: 'What compiled code links against' }
    ],
    nodes: [
      { id: 'quillc', label: 'quillc', role: 'interface', layer: 'drivers', summary: 'Batch compiler CLI: argument parsing, pipeline orchestration, diagnostics rendering.', paths: ['crates/quillc'], stats: { files: 41, loc: 6200 }, entry_points: [{ path: 'crates/quillc/src/main.rs', line: 18, label: 'CLI main' }] },
      { id: 'lsp', label: 'Language server', role: 'service', layer: 'drivers', summary: 'Long-lived process: incremental re-parse, hover, go-to-definition.', paths: ['crates/quill-lsp'], stats: { files: 63, loc: 9400 }, entry_points: [{ path: 'crates/quill-lsp/src/main.rs', line: 27, label: 'stdio server' }] },
      { id: 'play', label: 'Playground', role: 'interface', layer: 'drivers', summary: 'Browser editor that compiles to WebAssembly in a worker.', paths: ['playground'], stats: { files: 52, loc: 5100 }, entry_points: [{ path: 'playground/src/main.ts', line: 9, label: 'Page bootstrap' }] },
      { id: 'parser', label: 'Lexer & parser', role: 'library', layer: 'front', summary: 'Hand-written lexer and a Pratt parser with error recovery.', paths: ['crates/quill-syntax'], stats: { files: 88, loc: 15800 }, key_files: ['crates/quill-syntax/src/parser/expr.rs'], children: ['Lexer', 'Parser', 'Recovery'] },
      { id: 'sema', label: 'Type checker', role: 'library', layer: 'front', summary: 'Name resolution, bidirectional type inference, borrow rules.', paths: ['crates/quill-sema'], stats: { files: 147, loc: 29800 }, key_files: ['crates/quill-sema/src/infer/unify.rs'], children: ['Resolve', 'Infer', 'Borrow check'] },
      { id: 'ast', label: 'AST', role: 'contract', layer: 'front', summary: 'Syntax tree node types and source spans shared by every front-end pass.', paths: ['crates/quill-ast'], stats: { files: 34, loc: 4700 }, key_files: ['crates/quill-ast/src/node.rs'] },
      { id: 'qir', label: 'QIR', role: 'contract', layer: 'middle', summary: 'SSA intermediate representation, its verifier and text format.', paths: ['crates/quill-ir'], stats: { files: 71, loc: 11900 }, key_files: ['crates/quill-ir/src/verify.rs'] },
      { id: 'passes', label: 'Optimiser', role: 'pipeline', layer: 'middle', summary: 'Ordered pass pipeline: inlining, SROA, GVN, dead-code elimination.', paths: ['crates/quill-opt'], stats: { files: 96, loc: 18300 }, key_files: ['crates/quill-opt/src/pipeline.rs'] },
      { id: 'native', label: 'Native emitter', role: 'library', layer: 'back', summary: 'Instruction selection and register allocation for x86-64 and arm64.', paths: ['crates/quill-codegen'], stats: { files: 132, loc: 24600 }, key_files: ['crates/quill-codegen/src/regalloc/linear.rs'] },
      { id: 'wasm', label: 'Wasm emitter', role: 'library', layer: 'back', summary: 'Lowers QIR to WebAssembly modules.', paths: ['crates/quill-wasm'], stats: { files: 47, loc: 7300 } },
      { id: 'link', label: 'Link driver', role: 'tooling', layer: 'back', summary: 'Collects objects and invokes the system linker with the right flags.', paths: ['crates/quill-link'], stats: { files: 19, loc: 2100 } },
      { id: 'rt', label: 'Runtime & std', role: 'library', layer: 'runtime', summary: 'Allocator, panic machinery and the standard library, written in Quill.', paths: ['runtime', 'std'], stats: { files: 148, loc: 20100 }, key_files: ['runtime/alloc.ql', 'std/prelude.ql'] }
    ],
    externals: [
      { id: 'editors', label: 'Editors', role: 'interface', summary: 'Any LSP client.' },
      { id: 'ld', label: 'System linker', role: 'tooling', summary: 'ld, lld or link.exe.' }
    ],
    edges: [
      { from: 'quillc', to: 'parser', kind: 'call', label: 'parse_file()', evidence: { path: 'crates/quillc/src/pipeline.rs', line: 44 } },
      { from: 'quillc', to: 'passes', kind: 'call', label: 'run pipeline', evidence: { path: 'crates/quillc/src/pipeline.rs', line: 71 } },
      { from: 'quillc', to: 'link', kind: 'call', label: 'link()', evidence: { path: 'crates/quillc/src/pipeline.rs', line: 96 } },
      { from: 'editors', to: 'lsp', kind: 'call', label: 'LSP / stdio', evidence: { path: 'crates/quill-lsp/src/main.rs', line: 27 } },
      { from: 'lsp', to: 'parser', kind: 'call', label: 'reparse', evidence: { path: 'crates/quill-lsp/src/db.rs', line: 58 } },
      { from: 'lsp', to: 'sema', kind: 'call', label: 'diagnostics', evidence: { path: 'crates/quill-lsp/src/db.rs', line: 83 } },
      { from: 'play', to: 'wasm', kind: 'call', label: 'compile in worker', evidence: { path: 'playground/src/worker.ts', line: 22 } },
      { from: 'parser', to: 'sema', kind: 'data', label: 'AST', evidence: { path: 'crates/quill-sema/src/lib.rs', line: 31 } },
      { from: 'sema', to: 'qir', kind: 'data', label: 'lowered QIR', evidence: { path: 'crates/quill-sema/src/lower/mod.rs', line: 15 } },
      { from: 'qir', to: 'passes', kind: 'data', label: 'module', evidence: { path: 'crates/quill-opt/src/pipeline.rs', line: 12 } },
      { from: 'passes', to: 'native', kind: 'data', label: 'optimised QIR', evidence: { path: 'crates/quill-codegen/src/lib.rs', line: 40 } },
      { from: 'passes', to: 'wasm', kind: 'data', label: 'optimised QIR', evidence: { path: 'crates/quill-wasm/src/lib.rs', line: 22 } },
      { from: 'native', to: 'link', kind: 'data', label: 'object files', evidence: { path: 'crates/quill-link/src/lib.rs', line: 33 } },
      { from: 'link', to: 'ld', kind: 'call', label: 'spawn', evidence: { path: 'crates/quill-link/src/invoke.rs', line: 47 } },
      { from: 'parser', to: 'ast', kind: 'static', weight: 36 },
      { from: 'sema', to: 'ast', kind: 'static', weight: 52 },
      { from: 'native', to: 'rt', kind: 'static', weight: 7 }
    ],
    tours: [{
      title: 'From source text to an executable',
      steps: [
        { title: 'One pipeline, three drivers', body: 'quillc, the language server and the playground are thin. Each one calls into the same crates below.', focus: ['quillc', 'lsp', 'play'] },
        { title: 'Text becomes a typed tree', body: 'The parser produces an AST; the type checker resolves names and infers types over it.', focus: ['parser', 'ast', 'sema'] },
        { title: 'QIR is the waist', body: 'Everything above lowers into QIR and everything below reads it. Change QIR and you touch both sides.', focus: ['sema', 'qir', 'passes'] },
        { title: 'Two targets', body: 'The optimiser hands the same module to the native and Wasm emitters. Native output goes through the link driver.', focus: ['passes', 'native', 'wasm', 'link', 'ld'] }
      ]
    }]
  });

  S.push({
    key: 'ml', short: 'ML research',
    repo: {
      name: 'lumen', archetype: 'Research codebase',
      tagline: 'Vision-language pretraining experiments',
      purpose: 'Config-driven training code. An experiment is a YAML file; the CLI composes it, the trainer runs it on a cluster, and evaluation reads checkpoints back.',
      revision: 'e19f03b',
      stats: { files: 486, loc: 61000, languages: [['Python', 78], ['YAML', 13], ['Jupyter', 6], ['Shell', 3]] }
    },
    layers: [
      { id: 'experiments', label: 'Experiments', hint: 'Where a run is defined and inspected' },
      { id: 'training', label: 'Training', hint: 'The loop and what it optimises' },
      { id: 'data', label: 'Data', hint: 'Batches in, tensors out' },
      { id: 'platform', label: 'Platform', hint: 'Compute and artefacts' }
    ],
    nodes: [
      { id: 'cli', label: 'train / eval CLI', role: 'interface', layer: 'experiments', summary: 'Entry scripts that compose a config and start a run locally or on the cluster.', paths: ['lumen/cli'], stats: { files: 14, loc: 1900 }, entry_points: [{ path: 'lumen/cli/train.py', line: 31, label: 'lumen-train' }, { path: 'lumen/cli/eval.py', line: 24, label: 'lumen-eval' }] },
      { id: 'configs', label: 'Experiment configs', role: 'contract', layer: 'experiments', summary: 'Hydra YAML tree: model, data, optimiser and sweep definitions.', paths: ['configs'], stats: { files: 97, loc: 4100 }, key_files: ['configs/experiment/vitb_clip.yaml'] },
      { id: 'notebooks', label: 'Analysis notebooks', role: 'interface', layer: 'experiments', summary: 'Retrieval error analysis and embedding visualisations.', paths: ['notebooks'], stats: { files: 23, loc: 3600 } },
      { id: 'trainer', label: 'Training loop', role: 'pipeline', layer: 'training', summary: 'Distributed loop: gradient accumulation, mixed precision, resume.', paths: ['lumen/engine'], stats: { files: 38, loc: 7200 }, key_files: ['lumen/engine/trainer.py'] },
      { id: 'models', label: 'Model zoo', role: 'library', layer: 'training', summary: 'Vision towers, text towers and projection heads behind one registry.', paths: ['lumen/models'], stats: { files: 84, loc: 15300 }, key_files: ['lumen/models/registry.py'], children: ['Vision towers', 'Text towers', 'Heads'] },
      { id: 'losses', label: 'Losses', role: 'library', layer: 'training', summary: 'Contrastive, captioning and distillation objectives; LR schedules.', paths: ['lumen/losses'], stats: { files: 21, loc: 2800 } },
      { id: 'eval', label: 'Evaluation suite', role: 'pipeline', layer: 'training', summary: 'Zero-shot classification and retrieval benchmarks.', paths: ['lumen/eval'], stats: { files: 46, loc: 6900 } },
      { id: 'datasets', label: 'Dataset adapters', role: 'library', layer: 'data', summary: 'Webdataset readers, tokenisation and collation.', paths: ['lumen/data'], stats: { files: 59, loc: 8400 }, key_files: ['lumen/data/webdataset.py'] },
      { id: 'augment', label: 'Augmentation', role: 'pipeline', layer: 'data', summary: 'GPU image transforms and caption sampling.', paths: ['lumen/data/transforms'], stats: { files: 18, loc: 2200 } },
      { id: 'shards', label: 'Shard cache', role: 'storage', layer: 'data', summary: 'Local NVMe cache of tar shards with an LRU index.', paths: ['lumen/data/cache'], stats: { files: 9, loc: 1100 } },
      { id: 'launcher', label: 'Cluster launcher', role: 'platform', layer: 'platform', summary: 'Renders job specs and submits them; handles pre-emption.', paths: ['lumen/launch', 'scripts/slurm'], stats: { files: 27, loc: 2900 } },
      { id: 'ckpt', label: 'Checkpoint store', role: 'storage', layer: 'platform', summary: 'Atomic save, resume and best-k retention on shared storage.', paths: ['lumen/checkpoint'], stats: { files: 11, loc: 1400 } }
    ],
    externals: [
      { id: 'gpu', label: 'GPU scheduler', role: 'platform', summary: 'Slurm partition with pre-emptible nodes.' },
      { id: 'tracker', label: 'Run tracker', role: 'service', summary: 'Hosted metrics and artefact dashboard.' },
      { id: 'hub', label: 'Dataset hub', role: 'storage', summary: 'Remote bucket of image-text shards.' }
    ],
    edges: [
      { from: 'cli', to: 'trainer', kind: 'call', label: 'fit(cfg)', evidence: { path: 'lumen/cli/train.py', line: 58 } },
      { from: 'cli', to: 'eval', kind: 'call', label: 'run(cfg)', evidence: { path: 'lumen/cli/eval.py', line: 41 } },
      { from: 'cli', to: 'launcher', kind: 'call', label: '--cluster', evidence: { path: 'lumen/cli/train.py', line: 44 } },
      { from: 'configs', to: 'cli', kind: 'data', label: 'composed config', evidence: { path: 'lumen/cli/train.py', line: 31 } },
      { from: 'notebooks', to: 'ckpt', kind: 'data', label: 'load weights', evidence: { path: 'lumen/checkpoint/io.py', line: 72 } },
      { from: 'trainer', to: 'models', kind: 'call', label: 'forward', evidence: { path: 'lumen/engine/trainer.py', line: 143 } },
      { from: 'trainer', to: 'losses', kind: 'call', label: 'loss(batch)', evidence: { path: 'lumen/engine/trainer.py', line: 151 } },
      { from: 'datasets', to: 'trainer', kind: 'data', label: 'batches', evidence: { path: 'lumen/engine/trainer.py', line: 118 } },
      { from: 'trainer', to: 'ckpt', kind: 'data', label: 'save / resume', evidence: { path: 'lumen/engine/trainer.py', line: 207 } },
      { from: 'trainer', to: 'tracker', kind: 'call', label: 'log scalars', evidence: { path: 'lumen/engine/logging.py', line: 36 } },
      { from: 'eval', to: 'models', kind: 'call', label: 'encode', evidence: { path: 'lumen/eval/zeroshot.py', line: 62 } },
      { from: 'datasets', to: 'eval', kind: 'data', label: 'benchmarks', evidence: { path: 'lumen/eval/retrieval.py', line: 29 } },
      { from: 'datasets', to: 'augment', kind: 'call', label: 'transform', evidence: { path: 'lumen/data/webdataset.py', line: 94 } },
      { from: 'shards', to: 'datasets', kind: 'data', label: 'tar shards', evidence: { path: 'lumen/data/webdataset.py', line: 47 } },
      { from: 'hub', to: 'shards', kind: 'data', label: 'download', evidence: { path: 'lumen/data/cache/fetch.py', line: 18 } },
      { from: 'launcher', to: 'gpu', kind: 'call', label: 'sbatch', evidence: { path: 'lumen/launch/slurm.py', line: 66 } }
    ],
    tours: [{
      title: 'What happens when you start a run',
      steps: [
        { title: 'A run is a config', body: 'The CLI composes a YAML experiment and either runs it here or hands it to the launcher.', focus: ['configs', 'cli', 'launcher', 'gpu'] },
        { title: 'Data arrives as shards', body: 'Shards are pulled from the hub into a local cache, decoded by dataset adapters and augmented on the GPU.', focus: ['hub', 'shards', 'datasets', 'augment'] },
        { title: 'The loop', body: 'The trainer pulls batches, runs a model from the zoo, applies a loss, and logs to the tracker.', focus: ['datasets', 'trainer', 'models', 'losses', 'tracker'] },
        { title: 'Checkpoints close the circle', body: 'Evaluation and notebooks read the same checkpoints the trainer writes.', focus: ['trainer', 'ckpt', 'eval', 'notebooks'] }
      ]
    }]
  });

  S.push({
    key: 'firmware', short: 'Firmware',
    repo: {
      name: 'kestrel', archetype: 'Embedded firmware',
      tagline: 'Flight controller for small multirotors',
      purpose: 'A 1 kHz control loop on a Cortex-M7. Drivers publish sensor topics on a message bus; the estimator and controllers subscribe; outputs go to the motors. Nothing above the HAL touches a register.',
      revision: '3c7d5aa',
      stats: { files: 612, loc: 98000, languages: [['C++', 58], ['C', 31], ['CMake', 6], ['Python', 5]] }
    },
    layers: [
      { id: 'app', label: 'Application', hint: 'What the vehicle is trying to do' },
      { id: 'control', label: 'Control', hint: 'Estimate state, close the loop' },
      { id: 'middleware', label: 'Middleware', hint: 'How modules talk' },
      { id: 'drivers', label: 'Drivers', hint: 'One per device class' },
      { id: 'platform', label: 'Platform', hint: 'Board and kernel' }
    ],
    nodes: [
      { id: 'modes', label: 'Flight modes', role: 'library', layer: 'app', summary: 'Stabilise, altitude hold, position hold, return-to-home and their transitions.', paths: ['src/modules/modes'], stats: { files: 46, loc: 8100 }, key_files: ['src/modules/modes/mode_manager.cpp'] },
      { id: 'mission', label: 'Mission planner', role: 'library', layer: 'app', summary: 'Waypoint sequencing, geofence and failsafe triggers.', paths: ['src/modules/mission'], stats: { files: 33, loc: 5600 } },
      { id: 'telemetry', label: 'Telemetry link', role: 'service', layer: 'app', summary: 'MAVLink streams and command handling over the radio UART.', paths: ['src/modules/telemetry'], stats: { files: 52, loc: 9300 }, entry_points: [{ path: 'src/modules/telemetry/telemetry_main.cpp', line: 64, label: 'Task entry' }] },
      { id: 'ekf', label: 'State estimator', role: 'library', layer: 'control', summary: '24-state EKF fusing IMU, GPS, barometer and magnetometer.', paths: ['src/lib/ekf'], stats: { files: 71, loc: 16400 }, key_files: ['src/lib/ekf/ekf_predict.cpp'] },
      { id: 'attitude', label: 'Attitude control', role: 'library', layer: 'control', summary: 'Cascaded rate and angle loops at 1 kHz.', paths: ['src/modules/att_control'], stats: { files: 28, loc: 4200 }, entry_points: [{ path: 'src/modules/att_control/att_control_main.cpp', line: 51, label: 'Rate loop task' }] },
      { id: 'mixer', label: 'Motor mixer', role: 'library', layer: 'control', summary: 'Maps torque and thrust commands to per-motor outputs with saturation handling.', paths: ['src/lib/mixer'], stats: { files: 17, loc: 2300 } },
      { id: 'bus', label: 'Message bus', role: 'contract', layer: 'middleware', summary: 'Typed publish/subscribe topics; the only way modules exchange data.', paths: ['src/lib/bus', 'msg'], stats: { files: 94, loc: 7800 }, key_files: ['msg/vehicle_state.msg', 'src/lib/bus/topic.hpp'] },
      { id: 'params', label: 'Parameter store', role: 'storage', layer: 'middleware', summary: 'Tunable gains and limits persisted to flash with wear levelling.', paths: ['src/lib/params'], stats: { files: 22, loc: 3100 } },
      { id: 'sensors', label: 'Sensor drivers', role: 'library', layer: 'drivers', summary: 'IMU, barometer, magnetometer, GPS and RC receiver.', paths: ['src/drivers/imu', 'src/drivers/gps', 'src/drivers/baro', 'src/drivers/rc'], stats: { files: 83, loc: 13700 }, children: ['IMU', 'GPS', 'Baro', 'RC input'] },
      { id: 'outputs', label: 'Actuator output', role: 'library', layer: 'drivers', summary: 'DShot and PWM generation for ESCs and servos.', paths: ['src/drivers/dshot', 'src/drivers/pwm'], stats: { files: 24, loc: 3400 } },
      { id: 'hal', label: 'Board HAL', role: 'platform', layer: 'platform', summary: 'SPI, UART, timers and DMA for each supported board.', paths: ['boards', 'src/hal'], stats: { files: 108, loc: 17900 }, key_files: ['src/hal/spi.hpp', 'boards/kestrel_h7/board_config.h'] },
      { id: 'rtos', label: 'RTOS port', role: 'platform', layer: 'platform', summary: 'Kernel configuration, startup code, task and work-queue wrappers.', paths: ['platform/rtos'], stats: { files: 34, loc: 6200 }, entry_points: [{ path: 'platform/rtos/startup.c', line: 112, label: 'Reset handler' }] }
    ],
    externals: [
      { id: 'gcs', label: 'Ground station', role: 'interface', summary: 'Operator laptop or tablet over the telemetry radio.' },
      { id: 'airframe', label: 'Motors & ESCs', role: 'platform', summary: 'The physical vehicle.' }
    ],
    edges: [
      { from: 'sensors', to: 'bus', kind: 'data', label: 'sensor_* topics', evidence: { path: 'src/drivers/imu/icm42688.cpp', line: 203 } },
      { from: 'bus', to: 'ekf', kind: 'data', label: 'sensor_combined', evidence: { path: 'src/lib/ekf/ekf_main.cpp', line: 88 } },
      { from: 'ekf', to: 'attitude', kind: 'data', label: 'attitude, rates', evidence: { path: 'src/modules/att_control/att_control_main.cpp', line: 97 } },
      { from: 'modes', to: 'attitude', kind: 'call', label: 'setpoints', evidence: { path: 'src/modules/modes/mode_manager.cpp', line: 141 } },
      { from: 'mission', to: 'modes', kind: 'call', label: 'next waypoint', evidence: { path: 'src/modules/mission/navigator.cpp', line: 76 } },
      { from: 'attitude', to: 'mixer', kind: 'call', label: 'torque cmd', evidence: { path: 'src/modules/att_control/att_control_main.cpp', line: 164 } },
      { from: 'mixer', to: 'outputs', kind: 'call', label: 'motor outputs', evidence: { path: 'src/lib/mixer/mixer.cpp', line: 58 } },
      { from: 'outputs', to: 'airframe', kind: 'data', label: 'DShot', evidence: { path: 'src/drivers/dshot/dshot.cpp', line: 91 } },
      { from: 'bus', to: 'telemetry', kind: 'data', label: 'vehicle_state', evidence: { path: 'src/modules/telemetry/streams.cpp', line: 45 } },
      { from: 'telemetry', to: 'gcs', kind: 'data', label: 'MAVLink', evidence: { path: 'src/modules/telemetry/telemetry_main.cpp', line: 118 } },
      { from: 'modes', to: 'params', kind: 'data', label: 'gains, limits', evidence: { path: 'src/modules/modes/mode_manager.cpp', line: 39 } },
      { from: 'sensors', to: 'hal', kind: 'call', label: 'SPI / UART', evidence: { path: 'src/drivers/imu/icm42688.cpp', line: 57 } },
      { from: 'outputs', to: 'hal', kind: 'call', label: 'timers, DMA', evidence: { path: 'src/drivers/dshot/dshot.cpp', line: 33 } },
      { from: 'hal', to: 'rtos', kind: 'static', weight: 29 },
      { from: 'params', to: 'hal', kind: 'static', weight: 6 }
    ],
    tours: [{
      title: 'One pass around the control loop',
      steps: [
        { title: 'Sensors publish', body: 'Drivers read devices through the HAL and publish typed topics. They know nothing about who listens.', focus: ['hal', 'sensors', 'bus'] },
        { title: 'Estimate, then control', body: 'The estimator fuses sensor topics into a state. Attitude control closes the loop against setpoints from the active flight mode.', focus: ['bus', 'ekf', 'attitude', 'modes'] },
        { title: 'Out to the motors', body: 'The mixer turns torque commands into per-motor values; the output driver encodes them as DShot.', focus: ['attitude', 'mixer', 'outputs', 'airframe'] },
        { title: 'The link home', body: 'Telemetry subscribes to vehicle state and streams it to the ground station; commands come back the same way.', focus: ['bus', 'telemetry', 'gcs'] }
      ]
    }]
  });
  /* A deliberately dense map: 21 parts and 49 links, about three times the others. It is here to show what a
     style does when there is a lot of flow, which is where arrangements usually fall apart. */
  S.push({
    key: 'platform', short: 'Dense monorepo',
    repo: {
      name: 'meridian', archetype: 'Commerce platform',
      tagline: 'One monorepo behind four storefronts',
      purpose: 'Four client apps share an edge tier, five domain services and one event log. Almost everything talks to almost everything one layer down, which makes it a good test of how a view copes with many links.',
      revision: 'c07f1b9',
      stats: { files: 5230, loc: 684000, languages: [['TypeScript', 52], ['Kotlin', 27], ['Python', 11], ['SQL', 10]] }
    },
    layers: [
      { id: 'apps', label: 'Apps', hint: 'Four ways in' },
      { id: 'edge', label: 'Edge', hint: 'Public APIs' },
      { id: 'services', label: 'Services', hint: 'Business capabilities' },
      { id: 'shared', label: 'Shared', hint: 'Code every service imports' },
      { id: 'data', label: 'Data', hint: 'Stores and the jobs between them' }
    ],
    nodes: [
      { id: 'store', label: 'Storefront', role: 'interface', layer: 'apps', summary: 'Server-rendered shop: browse, cart, checkout.', paths: ['apps/storefront'], stats: { files: 640, loc: 88000 }, entry_points: [{ path: 'apps/storefront/src/server.ts', line: 22, label: 'SSR server' }], key_files: ['apps/storefront/src/routes/checkout.tsx'] },
      { id: 'admin', label: 'Admin console', role: 'interface', layer: 'apps', summary: 'Back office for catalogue, orders and refunds.', paths: ['apps/admin'], stats: { files: 510, loc: 64000 }, entry_points: [{ path: 'apps/admin/src/main.tsx', line: 11, label: 'SPA bootstrap' }] },
      { id: 'mobile', label: 'Mobile app', role: 'interface', layer: 'apps', summary: 'React Native shop with offline cart.', paths: ['apps/mobile'], stats: { files: 430, loc: 52000 }, entry_points: [{ path: 'apps/mobile/index.js', line: 5, label: 'App registry' }] },
      { id: 'partner', label: 'Partner portal', role: 'interface', layer: 'apps', summary: 'Self-service for marketplace sellers and their webhooks.', paths: ['apps/partner'], stats: { files: 190, loc: 21000 }, entry_points: [{ path: 'apps/partner/src/main.tsx', line: 9, label: 'SPA bootstrap' }] },
      { id: 'graph', label: 'GraphQL gateway', role: 'service', layer: 'edge', summary: 'One schema over every service; batching and per-field auth.', paths: ['edge/graph'], stats: { files: 380, loc: 47000 }, entry_points: [{ path: 'edge/graph/src/index.ts', line: 31, label: 'HTTP server' }], key_files: ['edge/graph/src/schema/index.ts'] },
      { id: 'auth', label: 'Auth', role: 'service', layer: 'edge', summary: 'Sessions, tokens and seller API keys.', paths: ['edge/auth'], stats: { files: 150, loc: 19000 }, entry_points: [{ path: 'edge/auth/src/Main.kt', line: 14, label: 'HTTP server' }] },
      { id: 'search', label: 'Search API', role: 'service', layer: 'edge', summary: 'Query parsing, facets and ranking over the product index.', paths: ['edge/search'], stats: { files: 120, loc: 15000 }, entry_points: [{ path: 'edge/search/app.py', line: 18, label: 'ASGI app' }] },
      { id: 'hooks', label: 'Webhooks', role: 'service', layer: 'edge', summary: 'Delivers order events to sellers with retries and signatures.', paths: ['edge/webhooks'], stats: { files: 70, loc: 8200 }, entry_points: [{ path: 'edge/webhooks/src/Worker.kt', line: 20, label: 'Queue worker' }] },
      { id: 'catalog', label: 'Catalog', role: 'service', layer: 'services', summary: 'Products, variants, media and categories.', paths: ['services/catalog'], stats: { files: 420, loc: 58000 }, key_files: ['services/catalog/src/domain/Product.kt'] },
      { id: 'orders', label: 'Orders', role: 'service', layer: 'services', summary: 'Cart to fulfilment: the order state machine.', paths: ['services/orders'], stats: { files: 560, loc: 79000 }, key_files: ['services/orders/src/domain/OrderState.kt'] },
      { id: 'pay', label: 'Payments', role: 'service', layer: 'services', summary: 'Authorise, capture, refund; reconciles with the card network.', paths: ['services/payments'], stats: { files: 310, loc: 43000 } },
      { id: 'stock', label: 'Inventory', role: 'service', layer: 'services', summary: 'Stock levels, reservations and shipment booking.', paths: ['services/inventory'], stats: { files: 260, loc: 34000 } },
      { id: 'price', label: 'Pricing', role: 'service', layer: 'services', summary: 'Price lists, promotions and tax.', paths: ['services/pricing'], stats: { files: 210, loc: 29000 } },
      { id: 'kit', label: 'Domain kit', role: 'library', layer: 'shared', summary: 'Money, identifiers, result types and the outbox helper.', paths: ['shared/kit'], stats: { files: 180, loc: 16000 }, key_files: ['shared/kit/src/Money.kt'] },
      { id: 'events', label: 'Event schemas', role: 'contract', layer: 'shared', summary: 'Avro schemas for everything written to the event log.', paths: ['shared/events'], stats: { files: 95, loc: 6100 }, key_files: ['shared/events/order/OrderPlaced.avsc'] },
      { id: 'flags', label: 'Feature flags', role: 'library', layer: 'shared', summary: 'Typed flag client with local evaluation.', paths: ['shared/flags'], stats: { files: 40, loc: 3900 } },
      { id: 'orderdb', label: 'Order DB', role: 'storage', layer: 'data', summary: 'Postgres: orders, payments, ledger entries.', paths: ['data/orderdb'], stats: { files: 210, loc: 14000 }, key_files: ['data/orderdb/migrations/0001_init.sql'] },
      { id: 'catdb', label: 'Catalog DB', role: 'storage', layer: 'data', summary: 'Postgres: products, stock and price lists.', paths: ['data/catalogdb'], stats: { files: 160, loc: 11000 } },
      { id: 'log', label: 'Event log', role: 'storage', layer: 'data', summary: 'Kafka topics; the only way services hear about each other.', paths: ['data/topics'], stats: { files: 60, loc: 2800 } },
      { id: 'index', label: 'Search index', role: 'storage', layer: 'data', summary: 'OpenSearch mappings and analysers for products.', paths: ['data/search'], stats: { files: 45, loc: 3100 } },
      { id: 'sync', label: 'Index sync', role: 'pipeline', layer: 'data', summary: 'Streams catalogue and stock changes into the search index.', paths: ['jobs/index-sync'], stats: { files: 85, loc: 9400 }, entry_points: [{ path: 'jobs/index-sync/main.py', line: 27, label: 'Stream job' }] }
    ],
    externals: [
      { id: 'idp', label: 'Identity provider', role: 'service', summary: 'Social and enterprise sign-in.' },
      { id: 'cards', label: 'Card network', role: 'service', summary: 'Authorisations, captures and chargebacks.' },
      { id: 'carriers', label: 'Carrier APIs', role: 'service', summary: 'Shipment booking and tracking.' }
    ],
    edges: [
      { from: 'store', to: 'graph', kind: 'call', label: 'GraphQL', evidence: { path: 'apps/storefront/src/api/client.ts', line: 40 } },
      { from: 'store', to: 'search', kind: 'call', label: 'search', evidence: { path: 'apps/storefront/src/api/search.ts', line: 12 } },
      { from: 'store', to: 'auth', kind: 'call', label: 'session', evidence: { path: 'apps/storefront/src/auth/session.ts', line: 28 } },
      { from: 'admin', to: 'graph', kind: 'call', label: 'GraphQL', evidence: { path: 'apps/admin/src/api/client.ts', line: 33 } },
      { from: 'admin', to: 'auth', kind: 'call', label: 'staff sign-in', evidence: { path: 'apps/admin/src/auth/login.ts', line: 19 } },
      { from: 'mobile', to: 'graph', kind: 'call', label: 'GraphQL', evidence: { path: 'apps/mobile/src/api/client.ts', line: 37 } },
      { from: 'mobile', to: 'auth', kind: 'call', label: 'session', evidence: { path: 'apps/mobile/src/auth/session.ts', line: 24 } },
      { from: 'mobile', to: 'search', kind: 'call', label: 'search', evidence: { path: 'apps/mobile/src/api/search.ts', line: 15 } },
      { from: 'partner', to: 'graph', kind: 'call', label: 'GraphQL', evidence: { path: 'apps/partner/src/api/client.ts', line: 29 } },
      { from: 'partner', to: 'auth', kind: 'call', label: 'API keys', evidence: { path: 'apps/partner/src/keys/api.ts', line: 17 } },
      { from: 'partner', to: 'hooks', kind: 'call', label: 'subscriptions', evidence: { path: 'apps/partner/src/hooks/api.ts', line: 21 } },
      { from: 'graph', to: 'auth', kind: 'call', label: 'verify token', evidence: { path: 'edge/graph/src/auth/verify.ts', line: 16 } },
      { from: 'auth', to: 'idp', kind: 'call', label: 'OIDC', evidence: { path: 'edge/auth/src/oidc/Client.kt', line: 44 } },
      { from: 'graph', to: 'catalog', kind: 'call', label: 'gRPC', evidence: { path: 'edge/graph/src/sources/catalog.ts', line: 23 } },
      { from: 'graph', to: 'orders', kind: 'call', label: 'gRPC', evidence: { path: 'edge/graph/src/sources/orders.ts', line: 26 } },
      { from: 'graph', to: 'price', kind: 'call', label: 'gRPC', evidence: { path: 'edge/graph/src/sources/pricing.ts', line: 19 } },
      { from: 'graph', to: 'stock', kind: 'call', label: 'gRPC', evidence: { path: 'edge/graph/src/sources/inventory.ts', line: 21 } },
      { from: 'search', to: 'catalog', kind: 'call', label: 'hydrate', evidence: { path: 'edge/search/hydrate.py', line: 34 } },
      { from: 'hooks', to: 'orders', kind: 'call', label: 'order lookup', evidence: { path: 'edge/webhooks/src/OrderClient.kt', line: 18 } },
      { from: 'orders', to: 'pay', kind: 'call', label: 'authorise', evidence: { path: 'services/orders/src/checkout/Pay.kt', line: 52 } },
      { from: 'orders', to: 'stock', kind: 'call', label: 'reserve', evidence: { path: 'services/orders/src/checkout/Reserve.kt', line: 38 } },
      { from: 'orders', to: 'price', kind: 'call', label: 'quote', evidence: { path: 'services/orders/src/checkout/Quote.kt', line: 27 } },
      { from: 'catalog', to: 'price', kind: 'call', label: 'list price', evidence: { path: 'services/catalog/src/price/Client.kt', line: 22 } },
      { from: 'pay', to: 'cards', kind: 'call', label: 'authorise', evidence: { path: 'services/payments/src/psp/Client.kt', line: 61 } },
      { from: 'stock', to: 'carriers', kind: 'call', label: 'book shipment', evidence: { path: 'services/inventory/src/ship/Carrier.kt', line: 35 } },
      { from: 'catalog', to: 'catdb', kind: 'data', label: 'products', evidence: { path: 'services/catalog/src/store/ProductRepo.kt', line: 29 } },
      { from: 'stock', to: 'catdb', kind: 'data', label: 'stock levels', evidence: { path: 'services/inventory/src/store/StockRepo.kt', line: 31 } },
      { from: 'price', to: 'catdb', kind: 'data', label: 'price lists', evidence: { path: 'services/pricing/src/store/PriceRepo.kt', line: 26 } },
      { from: 'orders', to: 'orderdb', kind: 'data', label: 'orders', evidence: { path: 'services/orders/src/store/OrderRepo.kt', line: 33 } },
      { from: 'pay', to: 'orderdb', kind: 'data', label: 'ledger', evidence: { path: 'services/payments/src/store/LedgerRepo.kt', line: 37 } },
      { from: 'orders', to: 'log', kind: 'data', label: 'order.*', evidence: { path: 'services/orders/src/outbox/Publish.kt', line: 24 } },
      { from: 'pay', to: 'log', kind: 'data', label: 'payment.*', evidence: { path: 'services/payments/src/outbox/Publish.kt', line: 22 } },
      { from: 'stock', to: 'log', kind: 'data', label: 'stock.*', evidence: { path: 'services/inventory/src/outbox/Publish.kt', line: 20 } },
      { from: 'catalog', to: 'log', kind: 'data', label: 'product.*', evidence: { path: 'services/catalog/src/outbox/Publish.kt', line: 21 } },
      { from: 'log', to: 'hooks', kind: 'data', label: 'order.*', evidence: { path: 'edge/webhooks/src/Consume.kt', line: 30 } },
      { from: 'log', to: 'sync', kind: 'data', label: 'product.*, stock.*', evidence: { path: 'jobs/index-sync/consume.py', line: 41 } },
      { from: 'sync', to: 'index', kind: 'data', label: 'documents', evidence: { path: 'jobs/index-sync/sink.py', line: 36 } },
      { from: 'search', to: 'index', kind: 'data', label: 'queries', evidence: { path: 'edge/search/index.py', line: 25 } },
      { from: 'catalog', to: 'kit', kind: 'static', weight: 64 },
      { from: 'orders', to: 'kit', kind: 'static', weight: 88 },
      { from: 'pay', to: 'kit', kind: 'static', weight: 51 },
      { from: 'stock', to: 'kit', kind: 'static', weight: 37 },
      { from: 'price', to: 'kit', kind: 'static', weight: 42 },
      { from: 'orders', to: 'events', kind: 'static', weight: 19 },
      { from: 'pay', to: 'events', kind: 'static', weight: 11 },
      { from: 'hooks', to: 'events', kind: 'static', weight: 8 },
      { from: 'graph', to: 'flags', kind: 'static', weight: 14 },
      { from: 'store', to: 'flags', kind: 'static', weight: 23 },
      { from: 'price', to: 'flags', kind: 'static', weight: 6 }
    ],
    tours: [{
      title: 'What one checkout touches',
      steps: [
        { title: 'Every app uses the same door', body: 'All four apps call the GraphQL gateway and Auth. Only the storefront and the mobile app talk to Search directly.', focus: ['store', 'admin', 'mobile', 'partner', 'graph', 'auth'] },
        { title: 'Orders drives the checkout', body: 'The gateway hands the cart to Orders, which asks Pricing for a quote, Inventory for a reservation and Payments for an authorisation.', focus: ['graph', 'orders', 'price', 'stock', 'pay'] },
        { title: 'Two databases, one log', body: 'Orders and Payments write to the order database; every service also publishes what happened to the event log.', focus: ['orders', 'pay', 'orderdb', 'log'] },
        { title: 'Everyone else listens', body: 'Webhooks and Index sync consume the log. Search reads the index that the sync job keeps fresh.', focus: ['log', 'hooks', 'sync', 'index', 'search'] }
      ]
    }]
  });
})();
