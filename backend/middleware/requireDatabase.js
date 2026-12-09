import mongoose from 'mongoose';

const requireDatabase = (req, res, next) => {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      message: 'Database is unavailable. No data was saved; please try again later.',
    });
  }

  return next();
};

export default requireDatabase;
