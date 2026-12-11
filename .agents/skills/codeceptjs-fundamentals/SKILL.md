---
name: codeceptjs-fundamentals
description: Read first when you write, read or debug a CodeceptJS test in a project built on The DevSecOps Toolbox. Explains the `I` actor and its helpers, `inject()`, custom helpers, plugins and the `await` rule, then how the toolbox wires CodeceptJS 4 (CommonJS files, `noGlobals`, the shared files in `.config/codeceptjs/`, the test container), and ends with a discovery of this project's own test suites.
---

# CodeceptJS fundamentals

Two parts, in order: the concepts, then a discovery of what this project has set up.
A guess about a helper, a step or a suite is wrong as often as it is right: run the discovery before you suggest a change.

## Concepts

### The actor and its helpers

`I` is the actor. Each `I.<method>()` call goes to the helper that provides that method.
The active helpers are exactly the keys under `helpers` in the config: `Playwright` drives the browser, `VisualHelper` compares screenshots, and a project may add its own.
A method that no active helper provides does not exist in this project, even when the CodeceptJS documentation lists it.

### The container and `inject()`

CodeceptJS keeps the actor, the helpers and the objects listed under `include` in one container.
A step file or a page object takes what it needs once, at the top: `const { I, LoginPage } = inject()`.
The names you can inject are the keys under `include`, plus `I`.

### Custom helpers

A custom helper extends `Helper` and adds new `I.<method>()` calls. It is registered under `helpers`, next to the built-in ones.
`I` does not exist inside a helper. To reach another helper, go through `this.helpers`, for example `this.helpers.Playwright.page`.
A helper adds a low-level ability. The tests keep using `I.*` calls.

### Plugins

A plugin listens to the events of a run, such as `test.start`, `step.failed` or `suite.after`. The full list is in `lib/event.js` of the `codeceptjs` package.
A plugin is turned on under `plugins` with `enabled: true`.
The toolbox sample config turns on `junitReporter`, `screenshot`, `retryFailedStep`, `pageInfo` and `storyboard`.
`task devsecops:test:check:red-is-real` reads the report that `junitReporter` writes: keep that plugin on.

### The `await` rule

CodeceptJS queues the steps and runs them in order. A plain action (`I.click`, `I.fillField`, `I.see`) needs no `await`.
Add `await` when you need a value back, as in `const title = await I.grabTitle()`, or when you call your own `async` function.

### Locators and waiting

An action takes a locator as plain text (a visible label, a placeholder, a `name`) or as an object: `{ css: '.toolbar' }`, `{ xpath: '//h1' }`, `{ role: 'button', name: 'Save' }`.
A second argument narrows the search: `I.click('Save', '.modal')`.
Actions wait for their element on their own. Add an `I.waitFor*()` call only for a change that no action waits for, such as a message that shows up after a network call. Avoid `I.wait(5)`.

### Gherkin

The toolbox writes its tests in Gherkin. A `.feature` file holds the sentences, and a step file holds the code behind each sentence.
The `gherkin` block of the config lists both: `features` (a glob) and `steps` (the files that call `Given`, `When` and `Then`).
Before you write a new step, look for an existing one that already matches the sentence.

## How the toolbox wires CodeceptJS

This part holds when `.config/codeceptjs/` exists. A project that only received the agent files wires CodeceptJS its own way: go straight to the discovery, and run its tests with its own commands.

### Versions and modules

`.config/codeceptjs/package.json` pins CodeceptJS 4 and Playwright. Their `node_modules` folder lives there, next to it, and nowhere else.
The toolbox files are CommonJS: `exports.config`, `require()` and `module.exports`, with no `"type": "module"` in that `package.json`. CodeceptJS 4 loads them as they are.

Guides written for CodeceptJS 4 in general tell you to add `"type": "module"` first, or to migrate a CommonJS project. Do neither here.
With `"type": "module"`, Node refuses every one of these files (`exports is not defined in ES module scope`), and `.config/` belongs to the toolbox anyway.

### `noGlobals`

The sample config sets `noGlobals: true`. Only these names stay global:

- `inject()`, `pause()`, `share()`, `codecept_dir` and `output_dir`;
- `Given`, `When`, `Then`, `And` and `DefineParameterType`, while the step files load.

`locate`, `secret`, `within`, `session`, `actor` and `Helper` come from the `codeceptjs` package.
A file under `project/tests/` cannot `require('codeceptjs')`: the package sits in `.config/codeceptjs/node_modules`, outside its folder tree, in the test container too.
Use a locator object where you would write `locate()`, and see how the project's own step files work before you reach for the others.

### Shared files

`.config/codeceptjs/` belongs to the toolbox: a project reads these files and never edits them.

- `codecept.conf.sample.js`: the model of a suite config. A project copies it to `project/tests/<suite>/codecept.conf.js` and adapts it.
- `steps_file.js`: the default `I` actor, the one the sample puts under `include`.
- `step_definitions/steps.js`: shared Gherkin steps, first in the sample's `gherkin.steps`.
- `visual-helper.js`: loads `VisualHelper` from `@digital-commons-official/codeceptjs-visual-helper`. It compares each screenshot to its baseline at `tolerance: 0`.
- `storyboard.js`: loads the storyboard engine from `@digital-commons-official/codeceptjs-storyboard`, both the plugin and the functions step files use: `storyboardStep`, `addStoryboardFrame`, `capturePageFrame`, `captureElementFrame` and `tryTo`.

The last two files are one-line bridges, required by a relative path such as `../../../.config/codeceptjs/storyboard.js`.
CodeceptJS 4 loads a helper with `import()`, and the visual helper package only publishes a `require` entry. A step file under `project/tests/` cannot load either package by its name.

### Runs

CodeceptJS runs in a container, through `task` only: `AGENTS.md` forbids `npx` and `docker compose` by hand.

- `task test -- --grep "@tag"` hands the tag to every test runner of the project.
- The project's own test tasks, in `project/Taskfile.yml`, name the suite's config: in `TASK_CODECEPTJS_CONFIG` when they call `codeceptjs:docker`, or after `--config`.
- The toolbox has no task for `codeceptjs check`, `list` or `dry-run`. The discovery below reads the files instead.

## Discover this project

1. **Find the suites.** `git ls-files '*codecept.conf*.js'` lists every config. `grep -n 'codecept.conf' project/Taskfile.yml` shows the task that runs each one. A project may have several suites, one per service.
2. **Read each config.** Note the helpers and their settings (browser, `url`, window size), the plugins that are on, the names under `include`, `gherkin.features` and `gherkin.steps`, and every helper or plugin loaded from a local file through `require:`.
3. **List the `I.*` methods you may call.** They are the methods of each active helper, for the version that `.config/codeceptjs/package.json` pins, plus the custom steps of the actor file under `include`, plus the methods of each local helper.
4. **List the scenarios.** Read the `.feature` files that `gherkin.features` matches, with their tags. The `read-feature` skill lists them by domain. For each sentence you plan to use, find its step in the `gherkin.steps` files.

## Report

Write a short summary per suite:

- the config path and the task that runs it;
- the helpers, with each value read from `process.env` given as such (`process.env.CODECEPTJS_BASE_URL`, not an address);
- the plugins that are on, the page objects, the custom helpers and steps;
- the features and their tags.

Then flag what does not fit: an `I.*` method that no active helper provides, a step file missing from `gherkin.steps`, or a file in ESM (`import`, `export`) in a suite of CommonJS files.
