/**
 * Temporary (issue #409): one CI run renders every frame the pinned scanner
 * image changes. A frame that differs from its baseline is logged and the
 * story goes on, so its actual lands in _output/ for a human to inspect.
 * Removed by the commit that takes those frames as baselines.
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
