// ==============================
// In-Memory TODO API (TypeScript)
// ==============================
// This file implements a simple REST API for managing TODO items without a database.
// All data is stored in an array in memory, so it resets every time the server restarts.

import express, { Request, Response, NextFunction } from "express";

import { v4 as uuidv4 } from "uuid"; // Generates unique IDs for TODO items.
// UUID stands for Universally Unique Identifier — it’s a 128-bit value (like a huge number) that’s extremely unlikely to be duplicated anywhere, ever.

// -------------------------------
// Step 1: Create an Express app
// -------------------------------
const appInMemory = express();

// This middleware allows Express to parse incoming JSON request bodies
// Without this, req.body will be undefined for POST/PUT requests
appInMemory.use(express.json());

// -------------------------------
// Step 2: In-memory storage
// -------------------------------
// We'll store our TODOs in a simple array of objects
interface Todo {
  id: string; // unique identifier
  title: string; // task title
  completed: boolean; // task status
}

let todos: Todo[] = []; // Starts empty

// -------------------------------
// Step 3: Routes
// -------------------------------

// GET /todos -> Return all todos
appInMemory.get("/todos", (req: Request, res: Response) => {
  res.json({ data: todos });
});

// POST /todos -> Add a new todo
appInMemory.post("/todos", (req: Request, res: Response) => {
  const { title } = req.body;

  // Validate that title is provided
  if (!title || typeof title !== "string") {
    return res
      .status(400)
      .json({ message: "Title is required and must be a string" });
  }

  // Create new todo
  const newTodo: Todo = {
    id: uuidv4(), // Generate unique ID
    title,
    completed: false,
  };

  todos.push(newTodo);

  res.status(201).json({ message: "Todo created", data: newTodo });
});

// PUT /todos/:id -> Update a todo's title or completed status
appInMemory.put("/todos/:id", (req: Request, res: Response) => {
  const { id } = req.params;
  const { title, completed } = req.body;

  const todoIndex = todos.findIndex((todo) => todo.id === id);
  if (todoIndex === -1) {
    return res.status(404).json({ message: "Todo not found" });
  } else {
    // Update only if fields are provided
    if (title !== undefined) {
      if (typeof title !== "string") {
        return res.status(400).json({ message: "Title must be a string" });
      }
      if (todos[todoIndex]) {
        todos[todoIndex].title = title;
      }
    }
    if (completed !== undefined) {
      if (typeof completed !== "boolean") {
        return res.status(400).json({ message: "Completed must be a boolean" });
      }
      if (todos[todoIndex]) {
        todos[todoIndex].completed = completed;
      }
    }

    res.json({ message: "Todo updated", data: todos[todoIndex] });
  }
});

// DELETE /todos/:id -> Delete a todo
appInMemory.delete("/todos/:id", (req: Request, res: Response) => {
  const { id } = req.params;

  const todoIndex = todos.findIndex((todo) => todo.id === id);
  if (todoIndex === -1) {
    return res.status(404).json({ message: "Todo not found" });
  }

  const deletedTodo = todos.splice(todoIndex, 1)[0]; // Remove and return deleted item

  res.json({ message: "Todo deleted", data: deletedTodo });
});

// -------------------------------
// Step 4: Global error handler
// -------------------------------
// This catches any errors thrown in routes and prevents stack traces from leaking in production.
appInMemory.use((err: any, req: Request, res: Response, next: NextFunction) => {
  console.error("Unexpected error (in-memory):", err);
  res.status(500).json({ message: "Internal Server Error" });
});

// -------------------------------
// Step 5: Export or run
// -------------------------------
// Export app for testing/demo purposes
export { appInMemory };

// Uncomment below to run directly with ts-node:
// const PORT = process.env.PORT || 4000;
// appInMemory.listen(PORT, () => console.log(`In-memory server running on http://localhost:${PORT}`));
