/* global inject Given When Then Before After */
const { I } = inject()
const SarifReportPage = require('../../pages/SarifReportPage')
const { screenText, terminalOutputFrame } = require('../helpers/terminalRender')
const { storyboardStep } = require('../../../../../.config/codeceptjs/storyboard')

// MegaLinter 10.1.0 runs its end-of-run reporters in the order the disk lists
// their files (every reporter ends up with the same processing order), so each
// machine prints these one-line messages at its own place around the summary.
// The cleanup line printed after the scan still counts the SARIF reports.
const MOVING_REPORTER_LINES = new RegExp('^(' + [
  '\\[ApiReporter\\] Not enabled',
  'To receive reports as email',
  '\\[SARIF Reporter\\] Generated SARIF report:',
  '\\[Updated Sources Reporter\\]'
].join('|') + ').*\\n', 'gm')

function nativeOutput (output) {
  return screenText(output)
    .replace(/ - \([\d.]+s\)/g, ' - (<elapsed>)')
    .replace(/\| [\d.]+s +\|/g, '| <elapsed>    |')
    .replace(MOVING_REPORTER_LINES, '')
    // How many files the generated project holds: it moves each time the
    // toolbox ships one more, and says nothing about the credentials.
    .replace(/( files on \[)\d+(\] found files)/g, '$1<count>$2')
}

let reports
Before(() => { reports = new SarifReportPage() })
After(() => reports.cleanup())

storyboardStep(Given, 'a generated project has fake repository credentials and an insecure transport', async () => {
  await terminalOutputFrame(I, 'sarif-controlled-project',
    '$ git remote -v ; cat project/transport.js project/quality.yml\n' + reports.prepare().trimEnd())
})

storyboardStep(When, 'the native security task rejects the transport without publishing credentials', async () => {
  await terminalOutputFrame(I, 'sarif-failed-scan',
    '$ task megalinter:ci\n' + nativeOutput(reports.run(false)))
})

storyboardStep(Then, 'correcting the transport keeps clean repository provenance in passing reports', async () => {
  await terminalOutputFrame(I, 'sarif-passing-scan',
    '$ task megalinter:ci\n' + nativeOutput(reports.run(true)))
})

storyboardStep(When, 'a native scan produces an invalid SARIF entry that must not be published', async () => {
  await terminalOutputFrame(I, 'sarif-refuses-invalid-report',
    '$ task megalinter:ci\n' + nativeOutput(reports.refuseInvalidReport()))
})
