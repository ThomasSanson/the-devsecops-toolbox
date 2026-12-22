/**
 * Temporary (issue #412): one CI run renders every frame of the runner failure
 * steps, which have no baseline yet, and those they change. A frame with no
 * baseline, or one that differs from it, is logged and the story goes on, so
 * its actual lands in _output/ for a human to inspect. Removed by the commit
 * that takes those frames as baselines.
 */
const VisualHelper = require('../../../../../.config/codeceptjs/visual-helper.js')

class CollectingVisual extends VisualHelper {
  async assertVisualMatch (imageName, options = {}) {
    try {
      return await super.assertVisualMatch(imageName, options)
    } catch (error) {
      console.log(`CHANGED FRAME ${imageName}: ${String(error.message).split('\n')[0]}`)
    }
  }
}

module.exports = CollectingVisual
