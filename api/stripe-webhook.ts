import { createHandlers } from '../server/handlers.js';
// The Web Request body is read as bytes before Stripe verifies its signature.
export default { fetch: createHandlers().webhook };
