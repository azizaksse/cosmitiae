import { internalMutation } from "./_generated/server";

/** One-off: rebrand the saved store settings. Run with `npx convex run tempUpdate:updateSettings`. */
export const updateSettings = internalMutation({
  args: {},
  handler: async (ctx) => {
    const settings = await ctx.db.query("settings").first();
    if (settings) {
      await ctx.db.patch(settings._id, {
        name: { ar: "Melanias Cosmetics", fr: "Melanias Cosmetics" },
        tagline: { ar: "الخيار المثالي لجمالكِ", fr: "Le choix idéal pour votre beauté" },
        deliveryDelay: { ar: "6 إلى 48 ساعة", fr: "6 h à 48 h" },
        originWilaya: 21,
        phone: "0666 14 77 51",
        whatsapp: "213666147751",
      });
    }
  },
});
