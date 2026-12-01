module.exports = {
  plugins: {
    'posthtml-expressions': {
      root: __dirname,
      locals: {
        NODE_ENV: process.env.NODE_ENV,
        HOLM: process.env.UTTERANCES_BACKEND === 'holm'
      }
    },
    'posthtml-include': {
      root: __dirname
    },
    'posthtml-md': {
      root: __dirname
    }
  }
};
