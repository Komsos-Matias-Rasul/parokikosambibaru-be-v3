const { newLogger } = require('../lib/logger');
const { newResponses } = require('../lib/responses');
const { newProfileController } = require('./profile');
const { newZaitunController } = require('./zaitun');
const { newEditorController } = require('./editor');
const { newImageController } = require('./image');
const { newAuthController } = require('./auth/auth_controller');
const { newUMKMController } = require('./umkm');

class Controller {
  constructor(db) {
    const logger = newLogger();
    const res = newResponses(logger);

    this.db = db;
    this.res = res;
    this.Profile = newProfileController(db, res);
    this.Zaitun = newZaitunController(db, res);
    this.Editor = newEditorController(db, res);
    this.Image = newImageController(db, res);
    this.Auth = newAuthController(db, res);
    this.UMKM = newUMKMController(db, res);

    this.ping = this.ping.bind(this);
  }

  async ping(req, res) {
    let conn;
    try {
      conn = await this.db.getConnection();
      await conn.ping();
      return this.res.successWithStatusJSON(req, res, 200, null, { message: 'pong' });
    } catch (err) {
      return this.res.abortDatabaseError(req, res, err, null);
    } finally {
      if (conn) conn.release();
    }
  }
}

function newController(db) {
  return new Controller(db);
}

module.exports = {
  Controller,
  newController,
};
