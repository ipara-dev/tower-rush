import whisperingPass from './whispering-pass.js';
export const LEVELS = [whisperingPass];
export const levelById = id => LEVELS.find(l => l.id === id);
