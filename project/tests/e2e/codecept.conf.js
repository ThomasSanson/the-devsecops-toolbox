/**
 * CodeceptJS Configuration — unified E2E suite
 *
 * Single entry point that replaces the former bootstrap/, gitlab/ and template/
 * suites. Scenarios prove their effects with pixel baselines wherever the
 * content is deterministic, through one of two capture styles:
 *
 *   1. Live-terminal capture (journey scenarios): the user's real ttyd/xterm
 *      session is screenshotted via support/terminal/capture.js, optionally
 *      anchored from a marker row to skip non-deterministic scrollback.
 *   2. Replayed output (support/helpers/terminalRender.js): a command that
 *      runs in the test runner itself, where no live terminal exists, has the
 *      bytes it printed replayed as a terminal card.
 *
 * GitLab-side effects are proven by page screenshots (masked: dates, avatars,
 * top bar, per-run project names) plus REST assertions where content is
 * volatile (token values, MR diffs).
 *
 * Visual regression is pixel-perfect (tolerance: 0). Chromium flags pin font and
 * color rendering so baselines are reproducible across local and CI runners.
 */

exports.config = {
  output: './_output',
  // CodeceptJS 4's default: nothing but the runner's own DSL is global.
  // Given/When/Then stay scope-injected while the step files load, and
  // inject()/codecept_dir/output_dir survive — the rest is imported.
  noGlobals: true,
  include: {
    I: '../../../.config/codeceptjs/steps_file.js',
    GitLabUserPage: './pages/GitLabUserPage.js',
    GitLabProjectPage: './pages/GitLabProjectPage.js'
  },
  helpers: {
    Playwright: {
      browser: 'chromium',
      url: 'http://gitlab:80', // DevSkim: ignore DS137138 -- Isolated test GitLab; never a deployed application endpoint.
      show: false,
      windowSize: '1024x768',
      waitForNavigation: 'domcontentloaded',
      ignoreHTTPSErrors: true,
      chromium: {
        args: [
          '--ignore-certificate-errors',
          '--font-render-hinting=none',
          '--disable-font-subpixel-positioning',
          '--disable-lcd-text',
          '--force-device-scale-factor=1',
          '--force-color-profile=srgb',
          '--use-angle=swiftshader-webgl'
        ]
      }
    },
    VisualHelper: {
      require: '../../../.config/codeceptjs/visual-helper.js',
      baselineDir: './screenshots/base/',
      diffDir: './screenshots/diff/',
      actualDir: './_output/',
      tolerance: 0,
      threshold: 0.1,
      // A missing reference fails on "No baseline image found". The helper's
      // default, 'missing', saved a screenshot of the window as the reference
      // and compared the page with it. A new reference comes only from
      // TASK_E2E_UPDATE_BASELINES=1 (support/helpers/pageVisual.js).
      captureBaseline: false
    },
    REST: {
      endpoint: 'http://gitlab:80' // DevSkim: ignore DS137138 -- Isolated test GitLab; never a deployed application endpoint.
    }
  },
  gherkin: {
    // CI shards narrow the run to their slice of feature FILES (one story per
    // file) via TASK_CODECEPTJS_FEATURES — a comma-separated list of paths
    // resolved from project/tests/e2e/shards.json. File-based selection is the
    // shard mechanism because run-workers' pool grep proved unreliable across
    // otherwise identical feature files. Local runs keep the full glob.
    features: process.env.TASK_CODECEPTJS_FEATURES
      ? process.env.TASK_CODECEPTJS_FEATURES.split(',')
      : './features/**/*.feature',
    steps: [
      '../../../.config/codeceptjs/step_definitions/steps.js',
      './support/steps/tdd-cycle.js',
      './support/steps/storyboard-layout.js',
      './support/steps/init-baseline.js',
      './support/steps/first-run-help.js',
      './support/steps/release-toggle.js',
      './support/steps/sarif-provenance.js',
      './support/steps/retired-linters.js',
      './support/steps/osv-scope.js',
      './support/steps/report-permissions.js',
      './support/steps/markdown-tables.js',
      './support/steps/shipped-tables.js',
      './support/steps/devskim-workspace.js',
      './support/steps/betterleaks-skipped-files.js',
      './support/steps/daily-contribution.js',
      './support/steps/dependency-safety.js',
      './support/steps/journey.js',
      './support/steps/template-matrix.js',
      './support/steps/team-compose-task.js',
      './support/steps/tag-per-runner.js',
      './support/steps/browser-cleanup.js',
      './support/steps/update-baselines-compose.js',
      './support/steps/shipped-guides.js',
      './support/steps/update-conflict.js',
      './support/steps/scanner-log-redaction.js',
      './support/steps/betterleaks-redact-config.js',
      './support/steps/init-token-lifecycle.js',
      './support/steps/version-pins.js',
      './support/steps/dictionary-timeout.js',
      './support/steps/missing-docker.js',
      './support/steps/renovate-detection.js',
      './support/steps/renovate-runtime.js',
      './support/steps/hybrid-ci.js',
      './support/steps/runner-cleanup.js',
      './support/steps/test-discipline.js',
      './support/steps/source-publication.js',
      './support/steps/publication-contracts.js',
      './support/steps/junit-control-characters.js',
      './support/steps/publication-update.js',
      './support/steps/env-layering.js',
      './support/steps/lychee-settings.js',
      './support/steps/go-install-zsh.js',
      './support/steps/deploy-only.js',
      './support/steps/deploy-only-pipeline.js',
      './support/steps/deploy-only-sync.js',
      './support/steps/deploy-only-release.js',
      './support/steps/copier-answers.js',
      './support/steps/megalinter-base-render.js',
      './support/steps/glab-busy-gitlab.js',
      './support/steps/git-fetch-retry.js',
      './support/steps/apt-update-retry.js',
      './support/steps/macos-tools.js'
    ]
  },
  plugins: {
    screenshot: { enabled: true },
    // Fills the storyboard header (feature/scenario titles, feature file,
    // re-run command) from each scenario's Gherkin metadata — see the module.
    storyboard: {
      require: '../../../.config/codeceptjs/storyboard.js',
      enabled: true,
      replayCommand: 'task test -- --grep "{tag}"'
    },
    // Writes a JUnit XML per worker under _output/junit/ so GitLab renders the
    // MR "Test summary" widget (artifacts:reports:junit). See the module header
    // for why this is a 40-line listener and not mocha-junit-reporter.
    junit: {
      require: './support/junit-reporter.js',
      enabled: true
    }
  },
  // Mocha-level retry: gives one second chance to scenarios that fail because
  // of parallel apt/go install contention (the only known flake source —
  // spawning multiple ubuntu containers simultaneously occasionally races on
  // apt-get lock or Go module mirror rate-limiting). Deterministic visual
  // mismatches will fail both attempts identically, so retry does not hide
  // real regressions.
  mocha: {
    retries: 1
  },
  name: 'e2e'
}
