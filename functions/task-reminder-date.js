function getTomorrowManilaDate(now = new Date()) {
  const dateParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const part = (type) => dateParts.find((item) => item.type === type).value;
  const tomorrow = new Date(Date.UTC(
    Number(part('year')),
    Number(part('month')) - 1,
    Number(part('day')) + 1,
  ));
  return tomorrow.toISOString().slice(0, 10);
}

module.exports = { getTomorrowManilaDate };
