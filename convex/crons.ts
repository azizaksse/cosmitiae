import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Pull parcel statuses from every connected carrier (delivered / returned move orders automatically).
crons.interval("sync carrier statuses", { minutes: 30 }, internal.dispatch.syncStatuses, {});

// Delivery prices from the carrier API (also refreshed when a shopper opens the order form).
crons.interval("refresh live delivery prices", { minutes: 10 }, internal.rates.refresh, {});
crons.daily("refresh pickup points", { hourUTC: 2, minuteUTC: 40 }, internal.rates.refresh, { force: true, desks: true });

// Housekeeping: expired sessions and old rate-limit hits.
crons.daily("cleanup", { hourUTC: 3, minuteUTC: 17 }, internal.maintenance.cleanup, {});

export default crons;
