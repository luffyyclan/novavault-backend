const mongoose = require("mongoose");

const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String, required: true },
    price: { type: Number, required: true },
    category: { type: String, required: true },
    image: { type: String, default: "" },
    badge: { type: String, default: "" }, // "HOT", "NEW", "RARE", etc
    keys: [{ type: String }], // digital keys/codes stored here
    totalStock: { type: Number, default: 0 },
    sold: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

// Virtual field for available stock
productSchema.virtual("stock").get(function () {
  return this.keys.length;
});

productSchema.set("toJSON", { virtuals: true });

module.exports = mongoose.model("Product", productSchema);
