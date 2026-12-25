/** `queue.board.token-issued` and `appointment.status:Arrived` become dictionary keys; the part after `:` is only a detail. */
export const auditActionKey = (code: string) => `auditlog.actions.${code.replace(/:.*$/, '').replace(/[.-]/g, '_')}`
