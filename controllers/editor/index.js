const articleMethods = require('./article');
const beritaMethods = require('./berita');
const categoryMethods = require('./category');
const editionMethods = require('./edition');
const writerMethods = require('./writer');

class EditorController {
  constructor(db, responses) {
    this.db = db;
    this.res = responses;

    const allMethods = {
      ...articleMethods,
      ...beritaMethods,
      ...categoryMethods,
      ...editionMethods,
      ...writerMethods,
    };

    for (const [name, fn] of Object.entries(allMethods)) {
      this[name] = fn.bind(this);
    }
  }
}

function newEditorController(db, responses) {
  return new EditorController(db, responses);
}

module.exports = {
  EditorController,
  newEditorController,
};
