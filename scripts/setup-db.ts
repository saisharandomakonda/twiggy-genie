import "dotenv/config";
import { setupDatabase } from "../src/lib/seed";

setupDatabase().then((counts) => console.log("Database ready:", counts));
