const express = require("express");
const multer = require("multer");
const mysql = require("mysql2/promise");
const path = require("path");
const fs = require("fs");
const cors = require("cors");

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use("/uploads", express.static("uploads"));

const dbConfig = {
  host: "localhost",
  user: "root",
  password: "",
  database: "jak",
};

// Create uploads directory if it doesn't exist
const uploadsDir = "uploads";
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    // Generate unique filename similar to the format you want
    const timestamp = Date.now();
    const randomNum = Math.round(Math.random() * 1000000);
    const ext = path.extname(file.originalname);
    const nameWithoutExt = path
      .parse(file.originalname)
      .name.toLowerCase()
      .replace(/[^a-z0-9]/g, "");
    const uniqueFilename = `file-${timestamp}${randomNum}-${nameWithoutExt}${ext}`;
    cb(null, uniqueFilename);
  },
});

const upload = multer({
  storage: storage,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB limit
  },
  fileFilter: (req, file, cb) => {
    // Allow specific file types
    const allowedTypes = /jpeg|jpg|png|gif|pdf|doc|docx|txt|mp4|avi|mov|wmv/;
    const extname = allowedTypes.test(
      path.extname(file.originalname).toLowerCase()
    );
    const mimetype = allowedTypes.test(file.mimetype);

    if (extname && mimetype) {
      return cb(null, true);
    } else {
      cb(new Error("File type not allowed"));
    }
  },
});

// Database connection function
async function getConnection() {
  try {
    const connection = await mysql.createConnection(dbConfig);
    return connection;
  } catch (error) {
    console.error("Database connection error:", error);
    throw error;
  }
}

// Initialize database table
async function initDatabase() {
  const connection = await getConnection();

  const createTableQuery = `
    CREATE TABLE IF NOT EXISTS files (
      id INT AUTO_INCREMENT PRIMARY KEY,
      filename VARCHAR(255) NOT NULL,
      original_name VARCHAR(255) NOT NULL,
      file_path VARCHAR(500) NOT NULL,
      file_size INT NOT NULL,
      mime_type VARCHAR(100) NOT NULL,
      uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      status ENUM('active', 'deleted') DEFAULT 'active',
      INDEX idx_filename (filename),
      INDEX idx_uploaded_at (uploaded_at)
    )
  `;

  try {
    await connection.execute(createTableQuery);
    console.log("Database table initialized successfully");
  } catch (error) {
    console.error("Error creating table:", error);
  } finally {
    await connection.end();
  }
}

// Root endpoint
app.get("/", (req, res) => {
  res.json({
    status: 200,
    message: "File Upload API is running",
    endpoints: {
      upload: "POST /api/upload",
    },
  });
});

app.post("/api/upload-file", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        status: 400,
        data: null,
        message: "No file uploaded.",
      });
    }
    const connection = await getConnection();
    const insertQuery = `
      INSERT INTO files (filename, original_name, file_path, file_size, mime_type)
      VALUES (?, ?, ?, ?, ?)
    `;
    const [result] = await connection.execute(insertQuery, [
      req.file.filename,
      req.file.originalname,
      req.file.path,
      req.file.size,
      req.file.mimetype,
    ]);
    await connection.end();
    const baseUrl = req.protocol + "://" + req.get("host");
    const filePath = `${baseUrl}/uploads/${req.file.filename}`;

    res.status(200).json({
      status: 200,
      data: {
        path: filePath,
      },
      message: "Successfully upload data.",
    });
  } catch (error) {
    console.error("Upload error:", error);
    if (error.code === "LIMIT_FILE_SIZE") {
      return res.status(400).json({
        status: 400,
        data: null,
        message: "File size too large. Maximum size is 10MB.",
      });
    }

    if (error.message === "File type not allowed") {
      return res.status(400).json({
        status: 400,
        data: null,
        message: "File type not allowed.",
      });
    }

    // Generic error response
    res.status(500).json({
      status: 500,
      data: null,
      message: "Failed to upload file.",
    });
  }
});

// Error handling middleware for multer
app.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    return res.status(400).json({
      status: 400,
      data: null,
      message: error.message,
    });
  }

  if (error.message) {
    return res.status(400).json({
      status: 400,
      data: null,
      message: error.message,
    });
  }

  res.status(500).json({
    status: 500,
    data: null,
    message: "Internal server error",
  });
});

async function startServer() {
  try {
    await initDatabase();
    app.listen(PORT, () => {
      console.log(`Server running on http://localhost:${PORT}`);
      console.log("Available endpoints:");
      console.log("GET  / - API information");
      console.log(
        'POST /api/upload - Upload file (form-data with "file" field)'
      );
      console.log("");
      console.log("Example usage:");
      console.log(
        'curl -X POST -F "file=@yourfile.jpg" http://localhost:3000/api/upload'
      );
    });
  } catch (error) {
    console.error("Failed to start server:", error);
    process.exit(1);
  }
}

startServer();
