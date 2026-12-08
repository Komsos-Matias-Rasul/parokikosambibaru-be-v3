const { randomUUID: uuidv4 } = require('crypto');
const errs = require('./const');

class Responses {
  constructor(logger) {
    this.logger = logger;
  }

  abortWithStatusJSON(req, res, err, msg, details, status, reqData = null) {
    const id = uuidv4();
    const payload = {
      _id: id,
      timestamp: Date.now(),
      data: {
        error: msg,
        details: details || '',
      },
    };

    res.status(status).json(payload);
    this.logger.error(req, status, err, id, reqData, payload);
  }

  successWithStatusJSON(req, res, status, reqData, resData) {
    const id = uuidv4();
    const payload = {
      _id: id,
      timestamp: Date.now(),
      data: resData,
    };

    res.status(status).json(payload);
    this.logger.info(req, status, id, reqData, payload);
  }

  successWithData(req, res, contentType, dataBuffer, fileName) {
    const id = uuidv4();
    if (contentType) {
      res.setHeader('Content-Type', contentType);
    }
    res.status(200).send(dataBuffer);
    this.logger.info(req, 200, id, null, fileName);
  }

  successWithStatusOKJSON(req, res, reqData, resData) {
    this.successWithStatusJSON(req, res, 200, reqData, resData);
  }

  abortDatabaseError(req, res, err, reqData = null) {
    this.abortWithStatusJSON(req, res, err, errs.ErrDatabase, '', 500, reqData);
  }

  abortDatabaseTimeout(req, res, err, reqData = null) {
    this.abortWithStatusJSON(req, res, err, errs.ErrTimeout, '', 500, reqData);
  }

  abortStorageError(req, res, err, reqData = null) {
    this.abortWithStatusJSON(req, res, err, errs.ErrStorage, '', 500, reqData);
  }

  abortReadFailure(req, res, err, reqData = null) {
    this.abortWithStatusJSON(req, res, err, errs.ErrReadFailure, '', 500, reqData);
  }

  abortNoObject(req, res, err, reqData = null) {
    this.abortWithStatusJSON(req, res, err, errs.ErrNoObject, '', 404, reqData);
  }

  abortInvalidArticle(req, res, err, details, reqData = null) {
    this.abortWithStatusJSON(req, res, err, errs.ErrInvalidArticle, details, 400, reqData);
  }

  // Note: Go v2 AbortInvalidBerita returns ErrInvalidArticle.Error() ("invalid article id")
  abortInvalidBerita(req, res, err, details, reqData = null) {
    this.abortWithStatusJSON(req, res, err, errs.ErrInvalidArticle, details, 400, reqData);
  }

  abortInvalidEdition(req, res, err, details, reqData = null) {
    this.abortWithStatusJSON(req, res, err, errs.ErrInvalidEdition, details, 400, reqData);
  }

  abortInvalidCategory(req, res, err, details, reqData = null) {
    this.abortWithStatusJSON(req, res, err, errs.ErrInvalidCategory, details, 400, reqData);
  }

  abortInvalidYear(req, res, err, details, reqData = null) {
    this.abortWithStatusJSON(req, res, err, errs.ErrInvalidYear, details, 400, reqData);
  }

  abortInvalidRequestBody(req, res, err, details, reqData = null) {
    this.abortWithStatusJSON(req, res, err, errs.ErrInvalidBody, details, 400, reqData);
  }

  abortArticleNotFound(req, res, err, details, reqData = null) {
    this.abortWithStatusJSON(req, res, err, errs.ErrArticleNotFound, details, 404, reqData);
  }

  // Note: Go v2 AbortEditionNotFound returns ErrArticleNotFound.Error() ("article not found")
  abortEditionNotFound(req, res, err, details, reqData = null) {
    this.abortWithStatusJSON(req, res, err, errs.ErrArticleNotFound, details, 404, reqData);
  }
}

function newResponses(logger) {
  return new Responses(logger);
}

module.exports = {
  Responses,
  newResponses,
};
