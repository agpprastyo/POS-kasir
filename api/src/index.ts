import { createApp } from "./app";
import { handleScheduled } from "./cron";

export default {
	fetch: createApp().fetch,
	scheduled: handleScheduled,
};
