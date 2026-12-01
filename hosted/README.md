# After Dark Scheduler

The public landing page and customer workspace are React components in `customer/components/`. Vite builds that frontend, and the existing Worker serves its output. The owner planner lives in `owner.html`; its Facebook routes and post queue use the existing Worker modules.

- `/welcome` is the public landing page and PWA install entry.
- `/app` accepts a Sites-authenticated customer. Opening the workspace joins the waitlist on Free. Customer scheduling opens in a future release.
- `/owner` is the owner planner. Self-service signups appear under **Admin → Waitlist** and **Users**.

The waitlist shares the existing admin storage. Enrollment uses the stable Sites account ID and conditional writes. Existing manually added records retain their place when a verified account with the same email signs in.

Run `npm ci`, `npm run build`, and `npm run validate` before deploying. The build produces `dist/server/index.js` and `dist/.openai/hosting.json`. Run `npm run dev` to preview with a simulated customer identity and temporary storage.
