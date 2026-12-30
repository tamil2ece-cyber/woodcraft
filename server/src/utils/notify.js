import Notification from '../models/Notification.js';

export async function createNotification({
  recipientRole,
  recipientUser,
  title,
  message,
  module,
  orderId,
  jobId,
  link,
}) {
  try {
    await Notification.create({
      recipientRole,
      recipientUser,
      title,
      message,
      module,
      orderId,
      jobId,
      link,
    });
  } catch (err) {
    console.error('Notification error:', err.message);
  }
}
