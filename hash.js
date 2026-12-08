const bcrypt = require('bcryptjs');

const password = process.argv[2] || 'masukin aj dsini pw nya janlup';
const hash = bcrypt.hashSync(password, 10);
console.log(hash);
