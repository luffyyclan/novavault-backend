const router = require("express").Router();
const Razorpay = require("razorpay");
const crypto = require("crypto");
const nodemailer = require("nodemailer");
const Order = require("../models/Order");
const Product = require("../models/Product");
const { authMiddleware, adminMiddleware } = require("../middleware/auth");

const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});

const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
});

// POST /api/orders/create - create Razorpay order
router.post("/create", authMiddleware, async (req, res) => {
  try {
    const { items } = req.body; // [{ productId, qty }]

    let totalAmount = 0;
    const orderItems = [];

    for (const item of items) {
      const product = await Product.findById(item.productId);
      if (!product || !product.isActive) return res.status(400).json({ error: `Product not found: ${item.productId}` });
      if (product.keys.length < item.qty) return res.status(400).json({ error: `Insufficient stock for: ${product.name}` });

      totalAmount += product.price * item.qty;
      orderItems.push({ product: product._id, productName: product.name, qty: item.qty, price: product.price });
    }

    const rzpOrder = await razorpay.orders.create({
      amount: totalAmount * 100, // paise
      currency: "INR",
      receipt: `nvault_${Date.now()}`,
    });

    const order = await Order.create({
      user: req.user.userId,
      userEmail: req.user.email,
      items: orderItems,
      totalAmount,
      razorpayOrderId: rzpOrder.id,
    });

    res.json({
      orderId: order._id,
      razorpayOrderId: rzpOrder.id,
      amount: rzpOrder.amount,
      currency: rzpOrder.currency,
      keyId: process.env.RAZORPAY_KEY_ID,
    });
  } catch (err) {
    console.error("Order create error:", err);
    res.status(500).json({ error: "Failed to create order" });
  }
});

// POST /api/orders/verify - verify payment + deliver keys via email
router.post("/verify", authMiddleware, async (req, res) => {
  try {
    const { razorpayOrderId, razorpayPaymentId, razorpaySignature, orderId } = req.body;

    // Verify signature
    const body = razorpayOrderId + "|" + razorpayPaymentId;
    const expectedSignature = crypto
      .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
      .update(body)
      .digest("hex");

    if (expectedSignature !== razorpaySignature) {
      await Order.findByIdAndUpdate(orderId, { status: "failed" });
      return res.status(400).json({ error: "Payment verification failed" });
    }

    const order = await Order.findById(orderId);
    if (!order) return res.status(404).json({ error: "Order not found" });

    // Deliver keys for each item
    const deliveredItems = [];
    for (const item of order.items) {
      const product = await Product.findById(item.product);
      const keys = product.keys.splice(0, item.qty);
      product.sold += item.qty;
      await product.save();
      item.deliveredKeys = keys;
      deliveredItems.push({ name: item.productName, keys });
    }

    order.razorpayPaymentId = razorpayPaymentId;
    order.status = "paid";
    order.deliveredAt = new Date();
    await order.save();

    // Send email with keys
    const keyList = deliveredItems
      .map((i) => `\n🔑 ${i.name}:\n${i.keys.map((k) => `   ${k}`).join("\n")}`)
      .join("\n");

    await transporter.sendMail({
      from: `"NovaVault" <${process.env.EMAIL_USER}>`,
      to: req.user.email,
      subject: "✅ NovaVault — Your Order is Delivered!",
      html: `
        <div style="font-family: monospace; background: #0a0f1a; color: #e2e8f0; padding: 32px; border-radius: 12px;">
          <h2 style="color: #00ff88;">✅ Payment Successful</h2>
          <p>Hi <strong>${req.user.name}</strong>, your order has been delivered!</p>
          <hr style="border-color: #1e2d3d;" />
          ${deliveredItems
            .map(
              (i) => `
            <div style="margin: 16px 0; padding: 16px; background: #0d1117; border-radius: 8px; border-left: 3px solid #00ff88;">
              <p style="margin:0; color:#00ff88; font-weight:bold;">${i.name}</p>
              ${i.keys.map((k) => `<p style="margin:4px 0; font-size:16px; letter-spacing:2px;">${k}</p>`).join("")}
            </div>`
            )
            .join("")}
          <hr style="border-color: #1e2d3d;" />
          <p style="color: #64748b; font-size: 12px;">Order ID: ${order._id} | NovaVault</p>
        </div>`,
    });

    res.json({ success: true, message: "Payment verified, keys delivered to your email!" });
  } catch (err) {
    console.error("Verify error:", err);
    res.status(500).json({ error: "Verification failed" });
  }
});

// GET /api/orders/my - user's own orders
router.get("/my", authMiddleware, async (req, res) => {
  try {
    const orders = await Order.find({ user: req.user.userId }).sort({ createdAt: -1 });
    res.json(orders);
  } catch {
    res.status(500).json({ error: "Failed to fetch orders" });
  }
});

// GET /api/orders/admin/all - admin all orders
router.get("/admin/all", adminMiddleware, async (req, res) => {
  try {
    const orders = await Order.find().sort({ createdAt: -1 }).populate("user", "name email");
    res.json(orders);
  } catch {
    res.status(500).json({ error: "Failed to fetch orders" });
  }
});

module.exports = router;
