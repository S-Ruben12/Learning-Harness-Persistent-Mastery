'use strict';
// Graph mastery is the only runtime engine. The retired algebra starter checks
// live in ../legacy for history; their saved data/evidence.json is never touched.
const graph = require('./graph-mastery.cjs');
exports.activate = function activate(ctx) {
  return graph.activateGraph(ctx);
};
