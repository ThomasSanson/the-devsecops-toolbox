exports.config = {
  output: './_output',
  // CodeceptJS 4's default: nothing but the runner's own DSL is global.
  // Given/When/Then stay scope-injected while the step files load, and
  // inject()/codecept_dir/output_dir survive — the rest is imported.
  noGlobals: true,
  include: {
    I: '../../../.config/codeceptjs/steps_file.js'
  },
  helpers: {
    Playwright: {
      browser: 'chromium',
      url: process.env.CODECEPTJS_BASE_URL,
      show: false,
      windowSize: '1920x1080',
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
      // A missing reference image fails the check. Only the update mode, on a
      // developer's machine, may take one: TASK_E2E_UPDATE_BASELINES=1 writes
      // it for a person to inspect before the commit. Left to the helper's
      // default ('missing'), the check saves a screenshot of the page as its
      // own reference and passes, in CI too.
      captureBaseline: process.env.TASK_E2E_UPDATE_BASELINES === '1' && !process.env.CI ? 'missing' : false
    }
  },
  hooks: [],
  gherkin: {
    features: './features/**/*.feature',
    steps: [
      '../../../.config/codeceptjs/step_definitions/steps.js',
      './step_definitions/application_steps.js'
    ]
  },
  plugins: {
    // The JUnit report `task devsecops:test:check:red-is-real` reads.
    junitReporter: {
      enabled: true,
      output: './_output/junit',
      outputName: 'results-1.xml'
    },
    screenshot: { enabled: true },
    retryFailedStep: { enabled: true },
    // ONE Gherkin sentence = ONE storyboard card = ONE pixel baseline: fills
    // the storyboard header from each scenario's metadata and renders the
    // Markdown storyboard when the test ends — see .config/codeceptjs/storyboard.js.
    storyboard: {
      require: '../../../.config/codeceptjs/storyboard.js',
      enabled: true,
      replayCommand: 'task test -- --grep "{tag}"'
    },
    pageInfo: {
      enabled: true,
      browserLogs: ["verbose", "debug", "info", "log", "warning", "error"]
    }
  },
  name: 'application-e2e'
}
