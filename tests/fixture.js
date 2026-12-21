// Fixed triangle for break and runout regression tests only.
const P = require('../physics.js');
module.exports = function triangle() {
  const balls = P.rack();
  const colors = 'rbrb8rrbbrbrbbr';
  for (let id = 1; id < balls.length; id++)
    balls[id].color = { r: 'red', b: 'blue', 8: 'black' }[colors[id - 1]];
  return balls;
};
