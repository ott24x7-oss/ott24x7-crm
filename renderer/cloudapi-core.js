/* Pure Cloud API display helpers, shared by the renderer and Node tests. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.CloudApiCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const words = {
    nobody: 'No eligible people were found.', params_missing: 'Fill in every template variable.',
    params_invalid: 'Check the highlighted template variables.', other_number: 'This broadcast belongs to another number.',
    template_error: 'This template cannot be sent. Refresh templates and choose an approved one.', account_error: 'Check this account in WhatsApp Manager.',
    rate_limited: 'Meta is limiting requests. Wait, then try again.', storage: 'WA-CRM could not save this change. Check disk space.',
    bad_state: 'This action is not available now.', bad_format: 'Check the values and number format.',
    media_unavailable: 'The selected file is unavailable. Choose it again.', header_variable: 'This template has an unsupported header variable.',
    button_variable: 'This template has unsupported variable buttons.', offline: 'You appear to be offline. Check your connection.',
    moved: 'This number was connected on another computer. Connect here again.',
    other_window: 'WA-CRM is open in another window. Send from that window, or close it.',
    app_closed: 'This broadcast stopped when WA-CRM was closed.', unconfirmed: 'Meta did not answer in time. The message may have been delivered, so it is not sent again.',
    window_closed: 'The 24-hour window is closed. Send an approved template from Broadcast.', opted_out: 'This person is on the STOP list.',
    no_optin: 'This person has not given WhatsApp permission.', not_connected: 'Connect a WhatsApp number first.',
    no_secure_storage: 'Secure storage is unavailable on this computer.', broadcast_running: 'Another broadcast is running or paused.',
    number_not_in_waba: 'That phone number ID was not found in this account.', bad_response: 'Meta returned an unreadable response.',
    timeout: 'Meta did not answer in time.', uncertain: 'The result is unknown. Check its status before trying again.',
    user: 'You paused this broadcast.', required: 'This is required.',
    server: 'The server could not complete this request.', unauthorized: 'The server could not verify this device.',
    relay_unavailable: 'WhatsApp Cloud API is not switched on for WA-CRM yet. Please try again later.', meta_error: 'Meta could not complete this request.',
    template_not_found: 'Refresh templates and choose an available template.', template_not_sendable: 'This template cannot be sent.',
    validation: 'Check the template fields.', not_found: 'This item could not be found.', changed: 'The audience changed. Review the new estimate.',
    queued_run: 'Waiting for another broadcast to finish.', disconnected: 'This number was disconnected.',
    optouts_not_ready: 'STOP settings are still syncing. Try again shortly.', media_required: 'Choose a header file.',
    file_too_large: 'That file is too large.', bad_file: 'That file could not be read.', cancelled: 'The action was cancelled.',
    not_subscribed: 'Subscribe the account in Meta.', invalid: 'This number is invalid.', duplicate: 'This number appears more than once.',
    invalid_token: 'Replace the access token.', failed: 'The action failed.', limit: 'Check the messaging limit in WhatsApp Manager.',
    permanent: 'This token does not expire.', quality_rating: 'Reported by Meta.', signature: 'Check the saved app secret.',
    temporary: 'This token expires later. Replace it before expiry.', unknown: 'Run the health check again.', bad_method: 'This action is unavailable.'
  };
  const codeText = code => words[String(code || '')] || ('Something went wrong (' + String(code || 'unknown') + ').');
  const csvCell = value => /^[\s]*[=+\-@]/.test(String(value)) ? "'" + value : String(value ?? '');
  const digits = value => String(value ?? '').replace(/@.*/, '').replace(/\D/g, '');
  // The engine reads a bare 10-digit number as Indian, so anything longer keeps its own country code.
  function plus(value) {
    const number = digits(value);
    return number.length > 10 && number[0] !== '0' ? '+' + number : number;
  }
  const tail = value => digits(value).slice(-10);
  // One entry per line, comma or semicolon. Spaces inside one number are kept together.
  function parsePasted(text) {
    const out = [];
    for (const line of String(text || '').split(/[\n\r]+/)) {
      let last = null;
      for (const entry of line.split(/[,;\t]+/)) {
        const part = entry.trim();
        if (!part) continue;
        // "919811110003, Kiran": words after a number on the same line are that person's name.
        if (last && !last.name && !/\d/.test(part)) { last.name = part; continue; }
        const pieces = digits(part).length > 15 ? part.split(/\s+/) : [part];
        pieces.forEach(piece => { last = { number: plus(piece) || piece }; out.push(last); });
      }
    }
    return out;
  }
  /** Turns any audience choice into [{number, name}]. Groups and hidden (@lid) ids are never phone numbers. */
  function audienceFrom(kind, data = {}) {
    const person = item => ({ number: plus(item.number || item.jid), ...(item.name ? { name: String(item.name) } : {}) });
    if (kind === 'paste') return parsePasted(data.pasted);
    if (kind === 'all') return (data.people || []).map(person);
    if (kind === 'commentflow') return (data.commentflow || []).map(person);
    if (kind === 'saved') {
      const audience = (data.audiences || []).find(item => String(item.id) === String(data.audienceId));
      return (audience?.items || []).filter(item => item.number || /@(c\.us|s\.whatsapp\.net)$/.test(String(item.jid || '')) || /^\+?\d+$/.test(String(item.jid || ''))).map(person);
    }
    return (data.leads || []).filter(item => digits(item.number) && (!data.type || item.type === data.type) && (!data.status || item.status === data.status)).map(person);
  }
  /** People in the audience whose permission is not recorded yet. */
  function withoutPermission(audience, people) {
    const key = value => { const n = digits(value); return n.length === 10 ? '91' + n : n; };
    const known = new Set((people || []).map(item => key(item.number)));
    return audience.filter(item => !known.has(key(item.number)));
  }
  const samePerson = (a, b) => tail(a).length >= 7 && tail(a) === tail(b);
  // Meta's published meanings, for the codes a shop is likely to meet.
  const metaCodes = { 190: 'The access token is no longer valid.', 130429: 'Too many messages at once.',
    131026: 'This person cannot get the message. The number may not be on WhatsApp.', 131042: 'There is a payment problem. Check the payment method in WhatsApp Manager.',
    131047: 'More than 24 hours passed since their last message.', 131049: 'Meta held this back because the person already gets many marketing messages.',
    131050: 'This person stopped marketing messages from you in WhatsApp.', 132001: 'The template does not exist in this language, or is not approved.' };
  const metaText = code => code ? (metaCodes[code] ? metaCodes[code] + ' ' : '') + 'Meta error code ' + String(code) + '.' : '';
  const healthNames = { relay: 'WA-CRM server', webhook: 'Webhook', last_event: 'Last event from Meta', app_secret: 'App secret',
    token: 'Access token', expiry: 'Token expiry', number_status: 'Phone number', quality: 'Quality rating',
    messaging_limit: 'Messaging limit', platform: 'Platform', subscribed: 'Account subscription' };
  const healthAdvice = {
    relay: 'Check your internet connection and run the check again. If it still fails, Cloud API may not be switched on for WA-CRM yet.',
    webhook: 'Paste the callback URL and verify token in Meta, then press Verify and save there.',
    last_event: 'Send any message to your number from another phone.',
    app_secret: 'The app secret does not match. Copy it again from App settings > Basic.',
    token: 'Create a new system user token with both WhatsApp permissions and replace the saved one.',
    expiry: 'Replace the token before it expires. A system user token can be set to never expire.',
    number_status: 'Open this number in WhatsApp Manager and check its status.',
    quality: 'Meta did not report this.', messaging_limit: 'Meta did not report this. See WhatsApp Manager.',
    platform: 'This number is not registered for Cloud API.', subscribed: 'Press Subscribe account in the setup steps.' };
  const healthCodes = { reachable: 'Reachable', verified: 'Verified', unverified: 'Not verified yet', received: 'Received', none: 'Nothing received yet',
    works: 'Working', scopes: 'Working', unavailable: 'Could not be checked', invalid: 'Not valid', permanent: 'Never expires', CONNECTED: 'Connected',
    CLOUD_API: 'Cloud API', subscribed: 'Subscribed', not_subscribed: 'Not subscribed', meta_error: 'Meta did not answer' };
  /** One health line in plain words: {name, word, advice, good}. */
  function healthLine(row) {
    // Meta answers a quality rating of its own; only GREEN is good news.
    const good = row.state === 'ok' && (row.id !== 'quality' || row.value === 'GREEN');
    const lowQuality = row.id === 'quality' && ['YELLOW', 'RED'].includes(row.value);
    let word = healthCodes[row.code] || '';
    if (row.id === 'app_secret') word = good ? 'No problem seen' : 'Does not match';
    if (row.id === 'token' && row.code === 'scopes' && !good) word = 'A permission is missing';
    if (row.id === 'expiry' && row.value) {
      const date = new Date(row.value);
      word = Number.isNaN(date.getTime()) ? 'Unknown' : (row.state === 'bad' ? 'Expired on ' : 'Expires on ') + date.toLocaleDateString();
    }
    if (row.id === 'last_event' && Number(row.value) > 0) word = new Date(Number(row.value)).toLocaleString();
    if (['quality', 'messaging_limit'].includes(row.id)) word = row.value ? readable(row.value) : 'Not reported';
    return { name: healthNames[row.id] || readable(row.id), word: word || readable(row.code) || 'Unknown', advice: good ? '' : lowQuality ? 'People are blocking or reporting your messages. Send less, and only to people who asked.' : healthAdvice[row.id] || '', good,
      bad: lowQuality || !['ok', 'unknown'].includes(row.state) };
  }
  function readable(value) {
    const text = String(value || '').replace(/_/g, ' ').toLowerCase();
    return text.charAt(0).toUpperCase() + text.slice(1);
  }
  function duration(ms) {
    const minutes = Math.max(0, Math.ceil(Number(ms || 0) / 60000)), hours = Math.floor(minutes / 60);
    return hours ? hours + ' h ' + (minutes % 60) + ' min' : minutes + ' min';
  }
  /** Same preview the user approved? Everything that changes who gets what, or what it says. */
  const sameRequest = (a, b) => !!a && !!b && JSON.stringify(a) === JSON.stringify(b);
  function timeLeft(until, now = Date.now()) {
    const ms = Math.max(0, Number(until || 0) - now);
    return { open: ms > 0, ms, minutes: Math.ceil(ms / 60000) };
  }
  /** The engine counts each person once, at the furthest status. People read "Sent" as everyone it reached. */
  function shownCount(counts, status) {
    const get = key => Number(counts?.[key] || 0);
    if (status === 'sent') return get('sent') + get('delivered') + get('read');
    if (status === 'delivered') return get('delivered') + get('read');
    return get(status);
  }
  const statusWord = value => {
    const words = { sending: 'Sending', in_appeal: 'In appeal', queued: 'Waiting', queued_run: 'Waiting', submitting: 'Sending', accepted: 'Accepted', sent: 'Sent', delivered: 'Delivered', read: 'Read', failed: 'Failed', unconfirmed: 'Not confirmed', skipped: 'Skipped', replied: 'Replied', approved: 'Approved', pending: 'In review', rejected: 'Rejected', paused: 'Paused', disabled: 'Disabled', running: 'Running', complete: 'Complete', cancelled: 'Cancelled' };
    return words[String(value || '').toLowerCase()] || (value ? readable(value) : 'Unknown');
  };
  return { codeText, csvCell, plus, parsePasted, audienceFrom, withoutPermission, samePerson, metaText, healthLine, readable, duration, sameRequest, timeLeft, shownCount, statusWord };
});
