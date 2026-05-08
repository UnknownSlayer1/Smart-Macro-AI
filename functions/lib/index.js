"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.stripeWebhook = exports.createStripeCheckoutSession = void 0;
const functions = require("firebase-functions");
const admin = require("firebase-admin");
const stripe_1 = require("stripe");
admin.initializeApp();
const stripe = new stripe_1.default(process.env.STRIPE_SECRET_KEY, {
    apiVersion: "2024-04-10",
});
// Callable function to create a checkout session
exports.createStripeCheckoutSession = functions.https.onCall(async (data, context) => {
    // Require authentication
    if (!context.auth) {
        throw new functions.https.HttpsError("unauthenticated", "User must be logged in to create a checkout session.");
    }
    const uid = context.auth.uid;
    const priceId = process.env.STRIPE_PRICE_ID;
    if (!priceId) {
        throw new functions.https.HttpsError("internal", "Stripe Price ID is not configured.");
    }
    try {
        const origin = data.returnUrl || "http://localhost:5173";
        const session = await stripe.checkout.sessions.create({
            payment_method_types: ["card"],
            mode: "subscription",
            line_items: [
                {
                    price: priceId,
                    quantity: 1,
                },
            ],
            success_url: `${origin}/?success=true&session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${origin}/?canceled=true`,
            client_reference_id: uid,
            metadata: {
                firebaseUID: uid,
            },
        });
        return { id: session.id, url: session.url };
    }
    catch (error) {
        console.error("Error creating Stripe Checkout session:", error);
        throw new functions.https.HttpsError("internal", "Unable to create Stripe Checkout session.");
    }
});
// Webhook listener
exports.stripeWebhook = functions.https.onRequest(async (req, res) => {
    var _a;
    const sig = req.headers["stripe-signature"];
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!sig || !webhookSecret) {
        res.status(400).send("Missing signature or webhook secret.");
        return;
    }
    let event;
    try {
        event = stripe.webhooks.constructEvent(req.rawBody, sig, webhookSecret);
    }
    catch (err) {
        console.error(`Webhook signature verification failed: ${err.message}`);
        res.status(400).send(`Webhook Error: ${err.message}`);
        return;
    }
    if (event.type === "checkout.session.completed") {
        const session = event.data.object;
        const uid = session.client_reference_id || ((_a = session.metadata) === null || _a === void 0 ? void 0 : _a.firebaseUID);
        const customerId = session.customer;
        if (uid && customerId) {
            try {
                await admin.firestore().collection("users").doc(uid).set({
                    stripeCustomerId: customerId,
                    subscriptionStatus: "active",
                    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                }, { merge: true });
                console.log(`Successfully updated subscription for user: ${uid}`);
            }
            catch (dbError) {
                console.error("Error updating Firestore:", dbError);
                res.status(500).send("Database Update Error");
                return;
            }
        }
        else {
            console.error("Missing UID or Customer ID in session.");
        }
    }
    res.status(200).send({ received: true });
});
//# sourceMappingURL=index.js.map