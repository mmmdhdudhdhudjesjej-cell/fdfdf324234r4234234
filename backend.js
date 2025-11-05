// backend.js - Disha_fit API Server (محسّن تماماً)

const express = require('express');
const { Pool } = require('pg');
const cors = require('cors');
require('dotenv').config();

const app = express();

// ✅ حد أقصى للبيانات
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ limit: '15mb', extended: true }));

// ✅ CORS
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  credentials: true
}));

app.options('*', cors());

// ✅ Neon PostgreSQL
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on('error', (err) => {
  console.error('❌ Database pool error:', err.message);
});

let adminPassword = process.env.ADMIN_PASSWORD || 'Disha_2025';
console.log('🔐 Admin Password set to: ' + (process.env.ADMIN_PASSWORD ? 'from .env' : 'default'));

async function loadAdminPassword() {
  try {
    const result = await pool.query(
      "SELECT value FROM admin_settings WHERE key = 'admin_password' LIMIT 1"
    );
    if (result.rows.length > 0) {
      adminPassword = result.rows[0].value;
      console.log('✅ Admin password loaded from database');
    }
  } catch (error) {
    console.log('⚠️ Could not load password from database, using default');
  }
}

async function initializeDB() {
  try {
    console.log('🔧 Initializing database...');

    // ✅ تحديث جدول الطلبات - بسيط وآمن
    await pool.query(`
      CREATE TABLE IF NOT EXISTS orders (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        phone VARCHAR(20) NOT NULL,
        email VARCHAR(255),
        package VARCHAR(255) NOT NULL,
        price NUMERIC(10, 2) NOT NULL,
        goal VARCHAR(255),
        weight NUMERIC(5, 2),
        height INTEGER,
        status VARCHAR(50) DEFAULT 'pending',
        image_body_base64 TEXT,
        image_payment_base64 TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS admin_settings (
        id SERIAL PRIMARY KEY,
        key VARCHAR(100) UNIQUE NOT NULL,
        value TEXT NOT NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    console.log('✅ Database tables ready');
    await loadAdminPassword();

  } catch (error) {
    console.error('❌ Database initialization error:', error.message);
    process.exit(1);
  }
}

// ✅ التهيئة
initializeDB();

// ========== Health Check ==========

app.get('/api/health', (req, res) => {
  res.json({
    status: 'OK',
    message: 'Server is running',
    timestamp: new Date().toISOString()
  });
});

app.get('/api/health-db', async (req, res) => {
  try {
    const result = await pool.query('SELECT NOW()');
    res.json({
      status: 'OK',
      message: 'Database connected',
      timestamp: result.rows[0].now
    });
  } catch (error) {
    console.error('❌ DB connection failed:', error.message);
    res.status(500).json({ 
      status: 'ERROR',
      message: 'Database connection failed',
      error: error.message 
    });
  }
});

// ========== Authentication API ==========

app.post('/api/auth/verify', (req, res) => {
  try {
    const { password } = req.body;

    if (!password) {
      return res.status(400).json({ error: 'Password required' });
    }

    if (password === adminPassword) {
      console.log('✅ Successful login attempt');
      res.json({ valid: true, message: 'Password is correct' });
    } else {
      console.log('❌ Failed login attempt');
      res.status(401).json({ valid: false, message: 'Invalid password' });
    }
  } catch (error) {
    console.error('❌ Auth error:', error.message);
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/auth/change-password', async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Both passwords required' });
    }

    if (currentPassword !== adminPassword) {
      return res.status(401).json({ error: 'Current password is incorrect' });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    adminPassword = newPassword;

    await pool.query(
      `INSERT INTO admin_settings (key, value) VALUES ('admin_password', $1)
       ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = CURRENT_TIMESTAMP`,
      [newPassword]
    );

    console.log('✅ Password changed successfully');
    res.json({ success: true, message: 'Password changed successfully' });
  } catch (error) {
    console.error('❌ Password change error:', error.message);
    res.status(500).json({ error: 'Failed to change password' });
  }
});

// ========== Orders API ==========

// الحصول على جميع الطلبات
app.get('/api/orders', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT 
        id, name, phone, email, package, price, goal, weight, height, status,
        image_body_base64 as image_body,
        image_payment_base64 as image_payment,
        created_at, updated_at
       FROM orders 
       ORDER BY created_at DESC 
       LIMIT 1000`
    );
    
    console.log(`✅ Loaded ${result.rows.length} orders`);
    res.json(result.rows);
  } catch (error) {
    console.error('❌ Error fetching orders:', error.message);
    res.status(500).json({ error: 'Failed to fetch orders' });
  }
});

// الحصول على طلب واحد
app.get('/api/orders/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query(
      `SELECT 
        id, name, phone, email, package, price, goal, weight, height, status,
        image_body_base64 as image_body,
        image_payment_base64 as image_payment,
        created_at, updated_at
       FROM orders WHERE id = $1`,
      [id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }
    
    res.json(result.rows[0]);
  } catch (error) {
    console.error('❌ Error fetching order:', error.message);
    res.status(500).json({ error: 'Failed to fetch order' });
  }
});

// ✅ دالة تنظيف Base64
function cleanBase64(base64String) {
  if (!base64String) return null;
  
  try {
    let cleaned = String(base64String).trim();
    
    // إزالة البادئة
    if (cleaned.startsWith('data:image')) {
      cleaned = cleaned.replace(/^data:image\/[^;]+;base64,/, '');
    }
    
    // تحقق من الطول
    if (cleaned.length < 50) {
      console.warn('⚠️ Base64 too small');
      return null;
    }
    
    console.log(`✅ Base64 cleaned: ${cleaned.length} bytes`);
    return cleaned;
  } catch (e) {
    console.warn('⚠️ Error cleaning Base64:', e.message);
    return null;
  }
}

// ✅ إنشاء طلب جديد
app.post('/api/orders', async (req, res) => {
  try {
    const body = req.body;
    
    console.log('📨 Request received:', {
      name: body.name,
      phone: body.phone,
      package: body.package,
      price: body.price,
      has_body_image: !!body.image_body,
      has_payment_image: !!body.image_payment
    });

    // ✅ التحقق من البيانات المطلوبة
    const { name, phone, package: pkg, price } = body;
    
    if (!name || !phone || !pkg || price === undefined || price === null) {
      console.error('❌ Missing required fields:', { name, phone, pkg, price });
      return res.status(400).json({ 
        error: 'Missing required fields: name, phone, package, price'
      });
    }

    // ✅ تنظيف البيانات
    const cleanName = String(name).trim();
    const cleanPhone = String(phone).trim();
    const cleanEmail = body.email ? String(body.email).trim() : null;
    const cleanPackage = String(pkg).trim();
    const cleanPrice = Number(price);
    const cleanGoal = body.goal ? String(body.goal).trim() : null;
    const cleanWeight = body.weight ? Number(body.weight) : null;
    const cleanHeight = body.height ? Number(body.height) : null;

    // ✅ التحقق من صحة الأرقام
    if (isNaN(cleanPrice) || cleanPrice <= 0) {
      return res.status(400).json({ error: 'Price must be a positive number' });
    }

    // ✅ تنظيف الصور
    const imageBody = cleanBase64(body.image_body);
    const imagePayment = cleanBase64(body.image_payment);

    console.log('📊 Processing order:', {
      name: cleanName,
      phone: cleanPhone,
      package: cleanPackage,
      price: cleanPrice,
      body_image_size: imageBody ? `${imageBody.length} bytes` : 'null',
      payment_image_size: imagePayment ? `${imagePayment.length} bytes` : 'null'
    });

    // ✅ إدراج الطلب
    const result = await pool.query(
      `INSERT INTO orders 
       (name, phone, email, package, price, goal, weight, height, status, 
        image_body_base64, image_payment_base64)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING 
        id, name, phone, email, package, price, goal, weight, height, status,
        image_body_base64 as image_body,
        image_payment_base64 as image_payment,
        created_at`,
      [
        cleanName,
        cleanPhone,
        cleanEmail,
        cleanPackage,
        cleanPrice,
        cleanGoal,
        cleanWeight,
        cleanHeight,
        'pending',
        imageBody,
        imagePayment
      ]
    );

    console.log('✅ Order created successfully:', result.rows[0].id);
    
    res.status(201).json({
      success: true,
      message: 'Order created successfully',
      ...result.rows[0]
    });

  } catch (error) {
    console.error('❌ Error creating order:', error.message);
    console.error('Error details:', error);
    
    if (error.message.includes('value too long for type')) {
      return res.status(413).json({ 
        error: 'Data too large',
        message: 'Images are too large. Please compress them more.'
      });
    }
    
    res.status(500).json({ 
      error: 'Failed to create order',
      message: error.message
    });
  }
});

// تحديث الطلب
app.put('/api/orders/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { name, phone, email, package: pkg, price, goal, weight, height, status, image_body, image_payment } = req.body;

    if (!name || !phone || !pkg || !price) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const imageBody = cleanBase64(image_body);
    const imagePayment = cleanBase64(image_payment);

    const result = await pool.query(
      `UPDATE orders
       SET name = $1, phone = $2, email = $3, package = $4, price = $5,
           goal = $6, weight = $7, height = $8, status = $9,
           image_body_base64 = COALESCE($10, image_body_base64),
           image_payment_base64 = COALESCE($11, image_payment_base64),
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $12
       RETURNING 
        id, name, phone, email, package, price, goal, weight, height, status,
        image_body_base64 as image_body,
        image_payment_base64 as image_payment`,
      [name, phone, email || null, pkg, price, goal || null, weight || null, height || null, status || 'pending', imageBody, imagePayment, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }

    console.log('✅ Order updated:', id);
    res.json(result.rows[0]);
  } catch (error) {
    console.error('❌ Error updating order:', error.message);
    res.status(500).json({ error: 'Failed to update order' });
  }
});

// حذف طلب
app.delete('/api/orders/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const result = await pool.query(
      'DELETE FROM orders WHERE id = $1 RETURNING id, name',
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }

    console.log('✅ Order deleted:', id);
    res.json({ message: 'Order deleted successfully' });
  } catch (error) {
    console.error('❌ Error deleting order:', error.message);
    res.status(500).json({ error: 'Failed to delete order' });
  }
});

// تحديث حالة الطلب
app.patch('/api/orders/:id/status', async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!status) {
      return res.status(400).json({ error: 'Status is required' });
    }

    const result = await pool.query(
      `UPDATE orders
       SET status = $1, updated_at = CURRENT_TIMESTAMP
       WHERE id = $2
       RETURNING id, name, phone, package, price, status`,
      [status, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }

    console.log('✅ Status updated:', id, '->', status);
    res.json(result.rows[0]);
  } catch (error) {
    console.error('❌ Error updating status:', error.message);
    res.status(500).json({ error: 'Failed to update status' });
  }
});

// الإحصائيات
app.get('/api/stats', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        COUNT(*)::int as total,
        COUNT(CASE WHEN status = 'pending' THEN 1 END)::int as pending,
        COUNT(CASE WHEN status = 'processing' THEN 1 END)::int as processing,
        COUNT(CASE WHEN status = 'completed' THEN 1 END)::int as completed,
        COUNT(CASE WHEN status = 'cancelled' THEN 1 END)::int as cancelled,
        COALESCE(SUM(CASE WHEN status = 'processing' THEN price ELSE 0 END), 0)::float as revenue
      FROM orders
    `);
    
    console.log('✅ Stats loaded');
    res.json(result.rows[0]);
  } catch (error) {
    console.error('❌ Error fetching stats:', error.message);
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

// ========== Error Handling ==========

app.use((err, req, res, next) => {
  console.error('🚨 Unhandled error:', err.message);
  res.status(500).json({ error: 'Internal server error' });
});

app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// ========== Server Startup ==========

if (process.env.VERCEL) {
  console.log('🚀 Running on Vercel');
  module.exports = app;
} else {
  const PORT = process.env.PORT || 5000;
  app.listen(PORT, () => {
    console.log(`🚀 Server running on http://localhost:${PORT}`);
    console.log(`📊 Health check: http://localhost:${PORT}/api/health`);
    console.log(`🔐 Admin password: ${adminPassword}`);
  });
}

module.exports = app;