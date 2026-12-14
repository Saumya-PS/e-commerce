// ==========================================
// One-time data copy: shop database -> support database
// ==========================================
// Copies OLD conversations, support tickets and AI action logs into the new
// ai-support-service database. It NEVER changes or deletes anything in the shop database.
// Safe to run more than once: records that already exist are skipped.
//
// Run it ONCE by an administrator (it is the only place that reads the shop database):
//   OLD_MONGO_URI=mongodb://127.0.0.1:27017/ecommerceDB \
//   MONGO_URI=mongodb://127.0.0.1:27017/aiSupportDB \
//   npm run migrate-from-main-db
require("dotenv").config();
const mongoose = require("mongoose");

const OLD_URI = process.env.OLD_MONGO_URI;
const NEW_URI =
  process.env.MONGO_URI || "mongodb://127.0.0.1:27017/aiSupportDB";

// Copies every document of one collection. `change` can adjust each document first.
async function copyCollection(oldDb, newDb, name, change) {
  const documents = await oldDb.collection(name).find({}).toArray();
  let copied = 0;

  for (const document of documents) {
    const exists = await newDb.collection(name).findOne({ _id: document._id });

    if (exists) {
      continue;
    }

    await newDb.collection(name).insertOne(await change(document));
    copied += 1;
  }

  console.log(
    `${name}: ${copied} copied, ${documents.length - copied} skipped`
  );
}



async function main() {
  if (!OLD_URI) {
    throw new Error(
      "Set OLD_MONGO_URI (the shop database) before running this script."
    );
  }

  if (OLD_URI === NEW_URI) {
    throw new Error("OLD_MONGO_URI and MONGO_URI must be different databases.");
  }

  const oldConnection = await mongoose.createConnection(OLD_URI).asPromise();
  const newConnection = await mongoose.createConnection(NEW_URI).asPromise();
  const oldDb = oldConnection.db;
  const newDb = newConnection.db;

  // The new service keeps names on the ticket, so look them up once here.
  const users = await oldDb
    .collection("users")
    .find(
      {},
      {
        projection: {
          name: 1,
          email: 1,
        },
      }
    )
    .toArray();

  const userById = new Map(
    users.map((user) => {
      return [String(user._id), user];
    })
  );

  await copyCollection(oldDb, newDb, "conversations", async (conversation) => {
    // The new service stores the order id as plain text.
    if (conversation.pendingAction && conversation.pendingAction.orderId) {
      conversation.pendingAction.orderId = String(
        conversation.pendingAction.orderId
      );
    }

    return conversation;
  });

  await copyCollection(oldDb, newDb, "supporttickets", async (ticket) => {
    const customer = userById.get(String(ticket.user));
    const agent = ticket.assignedAgent
      ? userById.get(String(ticket.assignedAgent))
      : null;

    ticket.customerName = customer ? customer.name : "Customer";
    ticket.customerEmail = customer ? customer.email : "";
    ticket.assignedAgentName = agent ? agent.name : "";

    return ticket;
  });

  await copyCollection(oldDb, newDb, "supportactionlogs", async (log) => {
    return log;
  });

  await oldConnection.close();
  await newConnection.close();
  console.log("Done. The shop database was not changed.");
}



main().catch((error) => {
  console.error("Migration failed:", error.message);
  process.exit(1);
});
