const SOURCE_GCS = 'google-cloud';
const SOURCE_INPUT = 'user-input';

function validateImgRequests(fileName, contentType) {
  if (typeof fileName !== 'string' || fileName.trim() === '') {
    return new Error('empty filename');
  }
  if (/[\/\\?%*:|"<>^]/.test(fileName)) {
    return new Error('invalid characters');
  }
  if (!/\.(png|jpe?g|webp)$/i.test(fileName)) {
    return new Error('invalid file extension');
  }
  if (typeof contentType !== 'string' || contentType.trim() === '') {
    return new Error('empty content type');
  }
  if (!/image\/(png|jpe?g|webp)$/i.test(contentType)) {
    return new Error('invalid content type');
  }
  return null;
}

module.exports = {
  SOURCE_GCS,
  SOURCE_INPUT,
  validateImgRequests,
};
