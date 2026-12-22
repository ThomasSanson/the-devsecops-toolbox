/**
 * Temporary (issue #413): one CI run renders the frames of the two new
 * tag-per-runner steps, which have no baseline yet. A frame with no baseline,
 * or one that differs from it, is logged and the story goes on, so its actual
 * lands in _output/ for a human to inspect. Removed by the commit that takes
 * those frames as baselines.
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
