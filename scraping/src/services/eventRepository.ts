// saving the data in firestore
import { db } from "../firebase.js";

export async function saveEvent(id: string, event: any) {
  console.log("Saving event to Firestore:", id, event.title);
  try {
    await db.collection("events").doc(id).set(event, { merge: true });
    console.log("Saved successfully:", id);
  } catch (err) {
    console.error("Error saving event:", err);
  }
}
