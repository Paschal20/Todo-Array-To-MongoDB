import express, { Express, Request, Response } from "express";
import mongoose, { Schema, model } from "mongoose";

const app: Express = express();
const port = 4070;
app.use(express.json());

mongoose
  .connect("mongodb://localhost:27017/TODO")
  .then(() => console.log("Working DB"))
  .catch((err: any) => {
    console.log("An error occures", err.message);
  });

interface ITodo {
  id: number;
  title: string;
  data: string;
  startDate: string;
  endDate: string;
}

const todoSchema = new Schema({
  id: { type: Number, required: true },
  title: { type: String, required: true },
  data: { type: String, required: true },
  startDate: { type: String, required: true },
  endDate: { type: String, required: true },
});

const Todo = model("myTodos", todoSchema);

app.get("/todos", async (req: Request, res: Response) => {
  try {
    const todos = await Todo.find();
    res.status(200).json({ message: "Gotten all todos successfully", todos });
  } catch (err: any) {
    res
      .status(500)
      .json({ message: "An error has occurred", err: err.message });
  }
});

app.post("/Create-todo", async (req: Request, res: Response) => {
  try {
    const { id, title, data, startDate, endDate } = req.body;
    const todoExists = await Todo.findOne({ id });
    if (todoExists)
      return res
        .status(400)
        .json({ message: "Todo already exists", data: todoExists });

    if (id && title && data && startDate && endDate) {
      const newTodo = Todo.create({ id, title, data, startDate, endDate });
      res.status(200).json({
        Message: "Created successfully",
        todos: { title, data, startDate, endDate },
      });
    } else {
      let theMessage = "Fill all inputs";
      if (!title) theMessage: "Title is reuired";
      if (!data) theMessage: "Data is reuired";
      if (!startDate) theMessage: "startDate is reuired";
      if (!endDate) theMessage: "EndState is reuired";
      res.status(400).json({ message: theMessage });
    }
  } catch (err: any) {
    res
      .status(500)
      .json({ message: "An error has occurred", err: err.message });
  }
});

app.get("/get-one/:id", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const getOneTodo = Todo.findById(id);

    if (!getOneTodo) {
      res.status(404).json({ message: "No todo on this path" });
    } else {
      res
        .status(200)
        .json({ message: "Gotten the specific todo", data: getOneTodo });
    }
  } catch (err: any) {
    res
      .status(500)
      .json({ message: "An error has occurred", err: err.message });
  }
});

app.patch("/update-todo/:id", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { title, data, startDate, endDate } = req.body;

    const updated = await Todo.findByIdAndUpdate(
      id,
      { title, data, startDate, endDate },
      { new: true }
    );
    if (!updated) return res.status(404).json({ message: "Todo not found" });
    res.status(200).json({ message: "Todo updated successfully" });
  } catch (err: any) {
    res
      .status(500)
      .json({ message: "An error has occurred", err: err.message });
  }
});

app.delete("/delete-todo:id", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const deleted = await Todo.findByIdAndDelete(id);
    if (!deleted) return res.status(404).json({ message: "Todo not found" });
    res.status(200).json({ message: "Todo deleted successfully" });
  } catch (err: any) {
    res
      .status(500)
      .json({ message: "An error has occurred", err: err.message });
  }
});

app.delete("/delete-every", async (req: Request, res: Response) => {
  try {
    await Todo.deleteMany();
    res.status(200).json({ message: "Todos deleted successfully" });
  } catch (err: any) {
    res
      .status(500)
      .json({ message: "An error has occurred", err: err.message });
  }
});

app.listen(port, () => {
  console.log(`http://localhost:${port}`);
});
