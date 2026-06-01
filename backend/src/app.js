const express = require("express");
const cors = require("cors");

const routes = require("./routes");
const { notFound, errorHandler } = require("./middlewares/errorHandler");

const app = express();

app.use(cors());
app.use(express.json({ limit: "15mb" }));

app.get("/api/health", (_req, res) => {
  res.json({ success: true, message: "MayBay API is healthy" });
});

app.use("/api", routes);
app.use(notFound);
app.use(errorHandler);

module.exports = app;
