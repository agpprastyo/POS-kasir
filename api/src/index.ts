import { createApp } from "./app";
import { handleScheduled } from "./cron";
import { OrderSyncDO } from "./durable-objects/OrderSyncDO";

export { OrderSyncDO };

export default {
	fetch: createApp().fetch,
	scheduled: handleScheduled,
};
