// ==============================
// todo_mongodb_explained.ts
// ==============================
// MongoDB TODO API (TypeScript + Mongoose) with deep inline explanations
//
// Model shape required by you:
// interface ITodo {
//   id: number;
//   title: string;
//   data: string;
//   startDate: string;
//   endDate: string;
// }
//
// Important design note (read this before the code):
// - This file stores a numeric `id` on each document (type Number).
// - To generate numeric ids we compute the current max `id` and add 1 when creating.
//   This is simple and OK for demos, but it has concurrency limitations (race conditions)
//   in real multi-process environments. For production, prefer one of:
//     * Use MongoDB ObjectId (the default `_id`) as the identifier (recommended).
//     * Use a dedicated counters collection (atomic increment) to generate numeric ids.
//     * Use a plugin like mongoose-sequence / findOneAndUpdate with $inc on a counter doc.
// - All important caveats are commented inline below.
// ==============================

import express, { Request, Response, NextFunction } from "express";
import mongoose from "mongoose";
import dotenv from "dotenv";

dotenv.config(); // load MONGO_URI from .env if provided

// -------------------------------
// Types used in this file
// -------------------------------

/**
 * The domain interface you requested.
 * Note: this describes the document content we store in Mongo (we also store createdAt/updatedAt).
 */
interface ITodo {
  id: number; // numeric id (server-assigned)
  title: string;
  data: string;
  startDate: string;
  endDate: string;
  createdAt?: Date;
  updatedAt?: Date;
}

/**
 * ValidationError type for returning validation problems to clients.
 * It is better than reusing ITodo for errors.
 */
interface ValidationError {
  field: string;
  message: string;
}

/**
 * Generic API response wrapper so responses are consistent:
 * { message: string, data?: T }
 */
interface ApiResponse<T = unknown> {
  message: string;
  data?: T;
}

// -------------------------------
// Express app and JSON middleware
// -------------------------------
const appMongo = express();
appMongo.use(express.json()); // parse JSON body for POST/PUT/PATCH

// -------------------------------
// Mongoose connection
// -------------------------------
const MONGO_URI = process.env.MONGO_URI || "mongodb://localhost:27017/todoapp"; // fallback for local demo

// Connect with options and provide friendly logs.
// In production, handle connection events (reconnect/close) and use proper timeouts.
mongoose
  .connect(MONGO_URI)
  .then(() => console.log("Connected to MongoDB"))
  .catch((err) => console.error("MongoDB connection error:", err.message));

// -------------------------------
// Mongoose schema & model
// -------------------------------

/**
 * We define a schema that *includes* a numeric `id` property, as requested.
 * - `id` is unique and indexed to make lookups by numeric id fast.
 * - We use timestamps for createdAt/updatedAt.
 *
 * NOTE: Using a separate numeric `id` duplicates Mongo's `_id`. This is sometimes done to match legacy APIs.
 */
const todoSchema = new mongoose.Schema<ITodo>(
  {
    id: { type: Number, required: true, unique: true, index: true }, // numeric client-facing id
    title: { type: String, required: true },
    data: { type: String, required: true },
    startDate: { type: String, required: true },
    endDate: { type: String, required: true },
  },
  {
    timestamps: true, // adds createdAt and updatedAt automatically
    versionKey: false, // remove __v (optional preference)
  }
);

// Create a strongly-typed model interface for TypeScript
type TodoDocument = mongoose.Document & ITodo;

const TodoModel = mongoose.model("Todo", todoSchema);

// -------------------------------
// Helpers (validation, id generation)
// -------------------------------

/**
 * validateTodoPayload
 * - Centralized validation for create (POST).
 * - Returns an array of ValidationError. Empty array => payload valid.
 */
function validateTodoPayload(payload: any): ValidationError[] {
  const errors: ValidationError[] = [];
  if (!payload) {
    errors.push({ field: "body", message: "Request body is required" });
    return errors;
  }
  if (!payload.title || typeof payload.title !== "string")
    errors.push({ field: "title", message: "title (string) is required" });
  if (!payload.data || typeof payload.data !== "string")
    errors.push({ field: "data", message: "data (string) is required" });
  if (!payload.startDate || typeof payload.startDate !== "string")
    errors.push({
      field: "startDate",
      message: "startDate (string) is required",
    });
  if (!payload.endDate || typeof payload.endDate !== "string")
    errors.push({ field: "endDate", message: "endDate (string) is required" });

  // More checks could be added (ISO date parsing, length limits, etc.)
  return errors;
}

/**
 * getNextNumericId (simple approach)
 * - Finds the current document with the highest `id` and returns id + 1.
 * - WARNING: This is not atomic. If two requests call this concurrently you can get duplicate ids.
 * - For production use a counters collection with findOneAndUpdate({ _id: 'todoid' }, { $inc: { seq: 1 }}, { new: true, upsert: true })
 *   which is atomic and safe across processes.
 */
async function getNextNumericId(): Promise<number> {
  const last = await TodoModel.findOne()
    .sort({ id: -1 })
    .select({ id: 1 })
    .lean();
  return last ? last.id + 1 : 1;
}

// -------------------------------
// Routes (CRUD)
// -------------------------------

/**
 * GET /todos
 * - Returns all todos. In a real app you'd paginate.
 */
appMongo.get(
  "/todos",
  async (
    req: Request,
    res: Response<ApiResponse<ITodo[]>>,
    next: NextFunction
  ) => {
    try {
      const docs = await TodoModel.find().lean(); // lean() returns plain JS objects (faster)
      // Map Mongoose docs to the ITodo interface shape if needed (they already contain id, title, ...)
      return res
        .status(200)
        .json({
          message: "Gotten all todos successfully",
          data: docs as ITodo[],
        });
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * POST /todos
 * - Create a new todo.
 * - Validates payload, generates numeric id (see getNextNumericId), creates and returns the created document.
 */
appMongo.post(
  "/todos",
  async (
    req: Request,
    res: Response<ApiResponse<ITodo | ValidationError[]>>,
    next: NextFunction
  ) => {
    try {
      const payload = req.body;
      const errors = validateTodoPayload(payload);
      if (errors.length) {
        // 400 Bad Request and return the validation errors (typed as ValidationError[])
        return res
          .status(400)
          .json({ message: "Invalid request", data: errors });
      }

      // generate a numeric id (demo approach)
      const newId = await getNextNumericId();

      // create the document
      const created = await TodoModel.create({
        id: newId,
        title: payload.title,
        data: payload.data,
        startDate: payload.startDate,
        endDate: payload.endDate,
      });

      // return 201 Created with the document
      return res
        .status(201)
        .json({
          message: "Created successfully",
          data: created.toObject() as ITodo,
        });
    } catch (err: any) {
      // Handle duplicate key error (race condition if numeric id duplicated)
      if (err.code === 11000 && err.keyPattern && err.keyPattern.id) {
        // Informative error: show how to mitigate — in production you'd retry or use atomic counter.
        return res
          .status(409)
          .json({
            message:
              "ID conflict (try again). Consider using an atomic counter for numeric ids.",
          });
      }
      return next(err);
    }
  }
);

/**
 * GET /todos/:id
 * - Find by numeric `id`, not Mongo _id.
 * - Accepts numeric path param. Validate it first.
 */
appMongo.get(
  "/todos/:id",
  async (
    req: Request,
    res: Response<ApiResponse<ITodo | null>>,
    next: NextFunction
  ) => {
    try {
      const idParam = Number(req.params.id);
      if (Number.isNaN(idParam))
        return res
          .status(400)
          .json({ message: "Invalid id (must be a number)" });

      const doc = await TodoModel.findOne({ id: idParam }).lean();
      if (!doc)
        return res.status(404).json({ message: "No todo on this path" });

      return res
        .status(200)
        .json({ message: "Gotten the specific todo", data: doc as ITodo });
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * PUT /todos/:id
 * - Full/partial update by numeric id.
 * - Uses findOneAndUpdate with runValidators to ensure schema rules apply.
 */
appMongo.put(
  "/todos/:id",
  async (
    req: Request,
    res: Response<ApiResponse<ITodo | ValidationError[]>>,
    next: NextFunction
  ) => {
    try {
      const idParam = Number(req.params.id);
      if (Number.isNaN(idParam))
        return res
          .status(400)
          .json({ message: "Invalid id (must be a number)" });

      const payload = req.body;
      // Optionally validate fields if present (we allow partial updates here)
      const validationErrors: ValidationError[] = [];
      if (payload.title !== undefined && typeof payload.title !== "string")
        validationErrors.push({
          field: "title",
          message: "title must be string",
        });
      if (payload.data !== undefined && typeof payload.data !== "string")
        validationErrors.push({
          field: "data",
          message: "data must be string",
        });
      if (
        payload.startDate !== undefined &&
        typeof payload.startDate !== "string"
      )
        validationErrors.push({
          field: "startDate",
          message: "startDate must be string",
        });
      if (payload.endDate !== undefined && typeof payload.endDate !== "string")
        validationErrors.push({
          field: "endDate",
          message: "endDate must be string",
        });

      if (validationErrors.length)
        return res
          .status(400)
          .json({ message: "Invalid request", data: validationErrors });

      // Build the update object only with provided fields
      const update: Partial<ITodo> = {};
      if (payload.title !== undefined) update.title = payload.title;
      if (payload.data !== undefined) update.data = payload.data;
      if (payload.startDate !== undefined) update.startDate = payload.startDate;
      if (payload.endDate !== undefined) update.endDate = payload.endDate;

      // { new: true } returns the updated doc. runValidators ensures schema checks run on update.
      const updated = await TodoModel.findOneAndUpdate(
        { id: idParam },
        update as any,
        { new: true, runValidators: true }
      ).lean();
      if (!updated) return res.status(404).json({ message: "Todo not found" });

      return res
        .status(200)
        .json({ message: "Todo updated successfully", data: updated as ITodo });
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * DELETE /todos/:id
 * - Delete by numeric id. Returns deleted document for convenience.
 */
appMongo.delete(
  "/todos/:id",
  async (
    req: Request,
    res: Response<ApiResponse<ITodo | null>>,
    next: NextFunction
  ) => {
    try {
      const idParam = Number(req.params.id);
      if (Number.isNaN(idParam))
        return res
          .status(400)
          .json({ message: "Invalid id (must be a number)" });

      const deleted = await TodoModel.findOneAndDelete({ id: idParam }).lean();
      if (!deleted) return res.status(404).json({ message: "Todo not found" });

      return res
        .status(200)
        .json({ message: "Todo deleted successfully", data: deleted as ITodo });
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * DELETE /todos
 * - Deletes all todos. Dangerous — should be protected behind auth.
 */
appMongo.delete(
  "/todos",
  async (
    _req: Request,
    res: Response<ApiResponse<null>>,
    next: NextFunction
  ) => {
    try {
      await TodoModel.deleteMany({});
      return res.status(200).json({ message: "Todos deleted successfully" });
    } catch (err) {
      return next(err);
    }
  }
);

// -------------------------------
// Global error handler
// - Last middleware; catches any errors forwarded by next(err)
// - Logs error details server-side and responds with safe client-facing message.
// -------------------------------
appMongo.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  console.error("Unexpected error (MongoDB):", err);

  if (process.env.NODE_ENV === "production") {
    // Keep responses generic in production to avoid leaking internals
    return res.status(500).json({ message: "Internal Server Error" });
  } else {
    // In development include error.message and stack to assist debugging
    return res
      .status(500)
      .json({
        message: "Internal Server Error",
        data: { message: err.message, stack: err.stack },
      });
  }
});

// -------------------------------
// Export app and run-if-main
// - Exporting the app enables supertest-style tests that import the app without starting a server.
// - The `require.main === module` pattern starts the server only when this file is executed directly.
// -------------------------------
export { appMongo };

if ((require as any).main === module) {
  const PORT = process.env.PORT || 4070;
  appMongo.listen(PORT, () => {
    console.log(`🚀 MongoDB Todo API running on http://localhost:${PORT}`);
  });
}

/*
-----------------------------------------
Developer notes & next steps / improvements
-----------------------------------------

1) Numeric id generation race conditions:
   - Today we use findOne().sort({id:-1}) to compute next id. This can cause duplicate id errors
     if two processes create docs at the same time.
   - Production solutions:
     a) Use MongoDB ObjectId (_id) as identifier (no extra code).
     b) Use a counters collection and atomic findOneAndUpdate({ _id:'todoid' }, { $inc: { seq: 1 }}, { new: true, upsert: true }).
     c) Use a plugin (mongoose-sequence) that handles this properly.

2) Indexing:
   - We set `id` as unique and indexed to allow efficient queries by numeric id.
   - For larger datasets, add additional indexes for fields you query (e.g., startDate).

3) Validation:
   - We use small inline validation functions here.
   - Consider using a schema validation library (Joi / Zod / express-validator) for consistent, reusable validation.

4) Error monitoring & logging:
   - Replace console.error with a structured logger (Pino / Winston) and send errors to an APM/Sentry for production.

5) Pagination:
   - GET /todos currently returns all docs. Add `?page=&limit=` for real APIs.

-----------------------------------------
Install / Dev commands
-----------------------------------------
npm install express mongoose dotenv
npm install --save-dev typescript ts-node @types/node @types/express

Run (dev):
MONGO_URI="mongodb://localhost:27017/todoapp" npx ts-node todo_mongodb_explained.ts

-----------------------------------------
*/
