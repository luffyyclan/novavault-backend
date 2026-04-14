const router = require("express").Router();
const Product = require("../models/Product");
const { adminMiddleware } = require("../middleware/auth");

// GET /api/products - public, returns products without keys
router.get("/", async (req, res) => {
  try {
    const { category } = req.query;
    const filter = { isActive: true };
    if (category && category !== "All") filter.category = category;

    const products = await Product.find(filter).select("-keys");
    res.json(products);
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch products" });
  }
});

// GET /api/products/categories - get all unique categories
router.get("/categories", async (req, res) => {
  try {
    const cats = await Product.distinct("category", { isActive: true });
    res.json(["All", ...cats]);
  } catch {
    res.status(500).json({ error: "Failed to fetch categories" });
  }
});

// POST /api/products - admin only, create product
router.post("/", adminMiddleware, async (req, res) => {
  try {
    const product = await Product.create(req.body);
    res.status(201).json(product);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// PUT /api/products/:id - admin only, update product
router.put("/:id", adminMiddleware, async (req, res) => {
  try {
    const product = await Product.findByIdAndUpdate(req.params.id, req.body, { new: true });
    if (!product) return res.status(404).json({ error: "Product not found" });
    res.json(product);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// POST /api/products/:id/keys - admin only, add keys to product
router.post("/:id/keys", adminMiddleware, async (req, res) => {
  try {
    const { keys } = req.body; // array of keys
    if (!keys || !Array.isArray(keys)) return res.status(400).json({ error: "Keys must be an array" });

    const product = await Product.findByIdAndUpdate(
      req.params.id,
      { $push: { keys: { $each: keys } }, $inc: { totalStock: keys.length } },
      { new: true }
    );
    res.json({ message: `${keys.length} keys added`, stock: product.keys.length });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// DELETE /api/products/:id - admin only
router.delete("/:id", adminMiddleware, async (req, res) => {
  try {
    await Product.findByIdAndUpdate(req.params.id, { isActive: false });
    res.json({ message: "Product deactivated" });
  } catch {
    res.status(500).json({ error: "Failed to delete product" });
  }
});

// GET /api/products/admin/all - admin only, all products with stock info
router.get("/admin/all", adminMiddleware, async (req, res) => {
  try {
    const products = await Product.find();
    res.json(products);
  } catch {
    res.status(500).json({ error: "Failed to fetch" });
  }
});

module.exports = router;
