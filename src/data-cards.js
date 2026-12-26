export const rowLimit = 60, columnLimit = 12, questionLimit = 24, responseLimit = 100;
export const questionTypes = { text: 'Texto', long: 'Párrafo', number: 'Número', date: 'Fecha', checkbox: 'Casilla' };
const list = (value, limit) => Array.isArray(value) ? value.slice(0, limit) : [];
const text = (value, length) => typeof value === 'string' ? value.slice(0, length) : '';

export function grid(rows) {
  const data = list(rows, rowLimit + 1).filter(Array.isArray);
  const width = Math.min(columnLimit, Math.max(1, ...data.map(row => row.length)));
  while (data.length < 2) data.push([]);
  return data.map(row => Array.from({ length: width }, (_, i) => text(row[i], 500)));
}

export function question(label = '', kind = 'text', answer = '') {
  if (typeof kind !== 'string' || !Object.hasOwn(questionTypes, kind)) kind = 'text';
  return { label: text(label, 180), kind, answer: kind === 'checkbox' ? answer === true : text(answer, 1000) };
}

export function normalizeForm(raw) {
  const questions = list(raw.questions, questionLimit).map(q => question(q?.label, q?.kind, q?.answer));
  const responses = list(raw.responses, responseLimit).filter(Array.isArray).map(row =>
    list(row, questionLimit).map(q => ({ label: text(q?.label, 180), value: text(q?.value, 1000) })));
  return { questions, responses };
}

export function submitAnswers(card) {
  if (!card.questions.length || card.responses.length >= responseLimit) return false;
  const row = card.questions.map(({ label, kind, answer }, i) => ({
    label: label || 'Pregunta ' + (i + 1), value: kind === 'checkbox' ? (answer ? 'Sí' : 'No') : answer,
  }));
  if (!row.some(item => item.value.trim())) return false;
  card.responses.push(row);
  for (const q of card.questions) q.answer = q.kind === 'checkbox' ? false : '';
  return true;
}

export const audioTypes = { mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', flac: 'audio/flac' };
export function validAudio(src, local) {
  if (typeof src !== 'string') return '';
  if (local && /^media\/[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}\.(?:mp3|m4a|wav|ogg|flac)$/.test(src)) return src;
  return /^data:audio\/(?:mpeg|mp4|wav|ogg|flac);base64,[a-zA-Z0-9+/]+={0,2}$/.test(src) ? src : '';
}
