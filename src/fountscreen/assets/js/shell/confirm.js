/** A modal yes/no confirmation, built on `components/dialog.js` (native `<dialog>`: inert page behind, focus trapped,
 * Escape cancels). Focus starts on the safe button and returns to the control that opened it. */
import { openDialog } from '../components/dialog.js';

/**
 * @param {{title:string, body:string, confirmLabel:string, cancelLabel:string}} opts
 * @returns {Promise<boolean>} true only when the learner chose the confirm button
 */
export async function confirmDialog({ title, body, confirmLabel, cancelLabel }) {
  const res = await openDialog({
    title, body, cancelValue: 'no',
    buttons: [{ label: cancelLabel, value: 'no', initial: true }, { label: confirmLabel, value: 'yes', cls: 'btn danger' }],
  });
  return res.value === 'yes';
}
