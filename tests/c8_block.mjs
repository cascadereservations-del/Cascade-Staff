// The card checklist (C8, Dec 31 2026) for the source-text harnesses: the pure block of checklist/index.html as it stands, and quiet stand-ins for its drawing functions.
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../checklist/index.html', import.meta.url), 'utf8').split(String.fromCharCode(13, 10)).join('\n');
export const c8Block = html.slice(html.indexOf('/* C8:BEGIN'), html.indexOf('/* C8:END */'));
export const C8_QUIET = 'const C8_renderPhotos = () => {}, C8_ready = async () => {}, C8_kitSync = () => {}, C8_refresh = () => {}, C8_openScreen = () => {}, C8_nextStep = () => null, C8_tagConfirm = () => {}, C8_bindConfirm = () => {};\n';
