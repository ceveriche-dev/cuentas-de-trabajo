
require("dotenv").config();

const express = require("express");
const mysql = require("mysql2/promise");
const mysqlNormal = require("mysql2");
const path = require("path");
const bcrypt = require("bcryptjs");
const session = require("express-session");

const MySQLStore = require("express-mysql-session")(session);

const app = express();
const PORT = process.env.PORT || 3000;

const requiredVariables = [
  "DB_HOST",
  "DB_USER",
  "DB_PASSWORD",
  "DB_NAME",
  "ADMIN_EMAIL",
  "ADMIN_PASSWORD_HASH",
  "SESSION_SECRET"
];

for (const variable of requiredVariables) {
  if (!process.env[variable]) {
    console.error(`Falta configurar ${variable} en el archivo .env`);
    process.exit(1);
  }
}

app.use(express.json());

if (process.env.NODE_ENV === "production") {
  app.set("trust proxy", 1);
}

const databaseConfig = {
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10
};

const database = mysql.createPool(databaseConfig);
const sessionPool = mysqlNormal.createPool(databaseConfig);

const sessionStore = new MySQLStore(
  {
    clearExpired: true,
    checkExpirationInterval: 900000,
    expiration: 86400000,
    createDatabaseTable: true
  },
  sessionPool
);

app.use(
  session({
    name: "cuentas.sid",
    secret: process.env.SESSION_SECRET,
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 24 * 60 * 60 * 1000
    }
  })
);

// ========================================
// INICIO DE SESIÓN
// ========================================

app.post("/api/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        mensaje: "Ingresa tu correo y contraseña."
      });
    }

    const correoCorrecto =
      email.trim().toLowerCase() ===
      process.env.ADMIN_EMAIL.trim().toLowerCase();

    const passwordCorrecta = await bcrypt.compare(
      password,
      process.env.ADMIN_PASSWORD_HASH
    );

    if (!correoCorrecto || !passwordCorrecta) {
      return res.status(401).json({
        mensaje: "Correo o contraseña incorrectos."
      });
    }

    req.session.regenerate((error) => {
      if (error) {
        console.error(error.message);
        return res.status(500).json({
          mensaje: "No se pudo iniciar la sesión."
        });
      }

      req.session.adminEmail = process.env.ADMIN_EMAIL;

      req.session.save((error) => {
        if (error) {
          console.error(error.message);
          return res.status(500).json({
            mensaje: "No se pudo guardar la sesión."
          });
        }

        res.json({
          mensaje: "Sesión iniciada correctamente."
        });
      });
    });
  } catch (error) {
    console.error("Error de inicio de sesión:", error.message);
    res.status(500).json({
      mensaje: "Ocurrió un error al iniciar sesión."
    });
  }
});

// ========================================
// CONSULTAR SESIÓN
// ========================================

app.get("/api/sesion", (req, res) => {
  res.json({
    autenticado: Boolean(req.session.adminEmail)
  });
});

// ========================================
// CERRAR SESIÓN
// ========================================

app.post("/api/logout", (req, res) => {
  req.session.destroy((error) => {
    if (error) {
      return res.status(500).json({
        mensaje: "No se pudo cerrar la sesión."
      });
    }

    res.clearCookie("cuentas.sid");

    res.json({
      mensaje: "Sesión cerrada correctamente."
    });
  });
});

// ========================================
// PROTEGER LAS DEMÁS RUTAS
// ========================================

function protegerApi(req, res, next) {
  if (!req.session.adminEmail) {
    return res.status(401).json({
      mensaje: "Debes iniciar sesión para acceder."
    });
  }

  next();
}

app.use("/api", protegerApi);

// ========================================
// COMPROBAR CONEXIÓN
// ========================================

app.get("/api/estado", async (req, res) => {
  try {
    await database.query("SELECT 1");

    res.json({
      mensaje: "Node.js está conectado correctamente con MySQL."
    });
  } catch (error) {
    console.error(error.message);
    res.status(500).json({
      mensaje: "No se pudo conectar con MySQL."
    });
  }
});

// ========================================
// CONSULTAR SECTORES
// ========================================

app.get("/api/sectores", async (req, res) => {
  try {
    const [sectores] = await database.query(
      "SELECT id, nombre, descripcion FROM sectores ORDER BY id"
    );

    res.json(sectores);
  } catch (error) {
    console.error(error.message);
    res.status(500).json({
      mensaje: "No se pudieron consultar los sectores."
    });
  }
});

// ========================================
// REGISTRAR CLIENTE Y ABONO INICIAL
// ========================================

app.post("/api/clientes", async (req, res) => {
  const {
    sector_id,
    nombre,
    telefono,
    total_cuenta,
    abono_inicial,
    fecha,
    hora
  } = req.body;

  const sectorId = Number(sector_id);
  const total = Number(total_cuenta);
  const abono = Number(abono_inicial);

  if (
    !Number.isInteger(sectorId) ||
    typeof nombre !== "string" ||
    !nombre.trim() ||
    !Number.isFinite(total) ||
    !Number.isFinite(abono) ||
    total < 0 ||
    abono < 0 ||
    abono > total
  ) {
    return res.status(400).json({
      mensaje: "Verifica los datos ingresados."
    });
  }

  let conexion;

  try {
    conexion = await database.getConnection();
    await conexion.beginTransaction();

    const fechaRegistro =
      fecha && hora ? `${fecha} ${hora}:00` : null;

    const [cliente] = await conexion.query(
      `INSERT INTO clientes
       (sector_id, nombre, telefono, fecha_registro)
       VALUES (?, ?, ?, COALESCE(?, CURRENT_TIMESTAMP))`,
      [
        sectorId,
        nombre.trim(),
        telefono || null,
        fechaRegistro
      ]
    );

    const clienteId = cliente.insertId;

    await conexion.query(
      `INSERT INTO cuentas (cliente_id, deuda_inicial)
       VALUES (?, ?)`,
      [clienteId, total]
    );

    if (abono > 0) {
      await conexion.query(
        `INSERT INTO pagos (cliente_id, monto)
         VALUES (?, ?)`,
        [clienteId, abono]
      );
    }

    await conexion.commit();

    res.status(201).json({
      mensaje: "Cliente registrado correctamente.",
      cliente_id: clienteId,
      total_cuenta: total,
      abono_inicial: abono,
      saldo_pendiente: total - abono
    });
  } catch (error) {
    if (conexion) await conexion.rollback();

    console.error("Error al registrar cliente:", error.message);

    res.status(500).json({
      mensaje: "No se pudo registrar el cliente."
    });
  } finally {
    if (conexion) conexion.release();
  }
});

// ========================================
// CONSULTAR CLIENTES
// ========================================

app.get("/api/clientes", async (req, res) => {
  try {
    const [clientes] = await database.query(`
      SELECT
        c.id,
        c.sector_id,
        c.nombre AS person,
        c.telefono AS phone,
        cu.deuda_inicial AS total,
        COALESCE(SUM(p.monto), 0) AS paid,
        cu.deuda_inicial - COALESCE(SUM(p.monto), 0) AS owed,
        DATE_FORMAT(c.fecha_registro, '%Y-%m-%d') AS date,
        DATE_FORMAT(c.fecha_registro, '%H:%i') AS time
      FROM clientes c
      INNER JOIN cuentas cu ON cu.cliente_id = c.id
      LEFT JOIN pagos p ON p.cliente_id = c.id
      GROUP BY
        c.id,
        c.sector_id,
        c.nombre,
        c.telefono,
        cu.deuda_inicial,
        c.fecha_registro
      ORDER BY c.id DESC
    `);

    res.json(
      clientes.map((cliente) => ({
        ...cliente,
        id: Number(cliente.id),
        sector: `sector-${cliente.sector_id}`,
        sector_id: Number(cliente.sector_id),
        total: Number(cliente.total),
        paid: Number(cliente.paid),
        owed: Number(cliente.owed)
      }))
    );
  } catch (error) {
    console.error("Error al consultar clientes:", error.message);

    res.status(500).json({
      mensaje: "No se pudieron consultar los clientes."
    });
  }
});

// ========================================
// REGISTRAR UN NUEVO PAGO
// ========================================

app.post("/api/clientes/:id/pagos", async (req, res) => {
  const clienteId = Number(req.params.id);
  const monto = Number(req.body.monto);
  const observacion = req.body.observacion || null;

  if (
    !Number.isInteger(clienteId) ||
    !Number.isFinite(monto) ||
    monto <= 0
  ) {
    return res.status(400).json({
      mensaje: "Verifica el cliente y el monto del pago."
    });
  }

  let conexion;

  try {
    conexion = await database.getConnection();
    await conexion.beginTransaction();

    const [cuentas] = await conexion.query(
      `SELECT
        cu.deuda_inicial,
        COALESCE(SUM(p.monto), 0) AS pagado
       FROM cuentas cu
       LEFT JOIN pagos p ON p.cliente_id = cu.cliente_id
       WHERE cu.cliente_id = ?
       GROUP BY cu.deuda_inicial`,
      [clienteId]
    );

    if (!cuentas.length) {
      await conexion.rollback();
      return res.status(404).json({
        mensaje: "No se encontró el cliente."
      });
    }

    const saldo =
      Number(cuentas[0].deuda_inicial) -
      Number(cuentas[0].pagado);

    if (monto > saldo) {
      await conexion.rollback();
      return res.status(400).json({
        mensaje: "El pago supera el saldo pendiente."
      });
    }

    await conexion.query(
      `INSERT INTO pagos (cliente_id, monto, observacion)
       VALUES (?, ?, ?)`,
      [clienteId, monto, observacion]
    );

    await conexion.commit();

    res.status(201).json({
      mensaje: "Pago registrado correctamente."
    });
  } catch (error) {
    if (conexion) await conexion.rollback();

    console.error("Error al registrar pago:", error.message);

    res.status(500).json({
      mensaje: "No se pudo registrar el pago."
    });
  } finally {
    if (conexion) conexion.release();
  }
});

// ========================================
// EDITAR CLIENTE Y SUS VALORES
// ========================================

app.put("/api/clientes/:id", async (req, res) => {
  const clienteId = Number(req.params.id);
  const { nombre, telefono, total_cuenta, pagado, fecha, hora } = req.body;

  const total = Number(total_cuenta);
  const nuevoPagado = Number(pagado);

  if (
    !Number.isInteger(clienteId) ||
    typeof nombre !== "string" ||
    !nombre.trim() ||
    !Number.isFinite(total) ||
    !Number.isFinite(nuevoPagado) ||
    total < 0 ||
    nuevoPagado < 0 ||
    nuevoPagado > total
  ) {
    return res.status(400).json({
      mensaje: "Verifica los datos del cliente."
    });
  }

  let conexion;

  try {
    conexion = await database.getConnection();
    await conexion.beginTransaction();

    const fechaRegistro =
      fecha && hora ? `${fecha} ${hora}:00` : null;

    const [resultado] = await conexion.query(
      `UPDATE clientes
       SET nombre = ?, telefono = ?,
           fecha_registro = COALESCE(?, fecha_registro)
       WHERE id = ?`,
      [
        nombre.trim(),
        telefono || null,
        fechaRegistro,
        clienteId
      ]
    );

    if (!resultado.affectedRows) {
      const [existe] = await conexion.query(
        "SELECT id FROM clientes WHERE id = ?",
        [clienteId]
      );

      if (!existe.length) {
        await conexion.rollback();
        return res.status(404).json({
          mensaje: "No se encontró el cliente."
        });
      }
    }

    const [cuentas] = await conexion.query(
      "SELECT cliente_id FROM cuentas WHERE cliente_id = ?",
      [clienteId]
    );

    if (!cuentas.length) {
      await conexion.rollback();
      return res.status(404).json({
        mensaje: "No se encontró la cuenta del cliente."
      });
    }

    await conexion.query(
      "UPDATE cuentas SET deuda_inicial = ? WHERE cliente_id = ?",
      [total, clienteId]
    );

    const [pagos] = await conexion.query(
      `SELECT id, monto FROM pagos
       WHERE cliente_id = ?
       ORDER BY fecha_pago DESC, id DESC`,
      [clienteId]
    );

    let pagadoActual = pagos.reduce(
      (sum, pago) => sum + Number(pago.monto),
      0
    );

    if (nuevoPagado > pagadoActual) {
      const diferencia = nuevoPagado - pagadoActual;

      await conexion.query(
        "INSERT INTO pagos (cliente_id, monto, observacion) VALUES (?, ?, ?)",
        [clienteId, diferencia, "Ajuste al editar el registro"]
      );
    } else if (nuevoPagado < pagadoActual) {
      let reduccion = pagadoActual - nuevoPagado;

      for (const pago of pagos) {
        if (reduccion <= 0) break;

        const montoPago = Number(pago.monto);

        if (montoPago <= reduccion) {
          await conexion.query(
            "DELETE FROM pagos WHERE id = ?",
            [pago.id]
          );
          reduccion -= montoPago;
        } else {
          await conexion.query(
            "UPDATE pagos SET monto = ? WHERE id = ?",
            [montoPago - reduccion, pago.id]
          );
          reduccion = 0;
        }
      }
    }

    await conexion.commit();

    res.json({
      mensaje: "Cliente actualizado correctamente."
    });
  } catch (error) {
    if (conexion) await conexion.rollback();

    console.error("Error al editar cliente:", error.message);

    res.status(500).json({
      mensaje: "No se pudo actualizar el cliente."
    });
  } finally {
    if (conexion) conexion.release();
  }
});

// ========================================
// ELIMINAR CLIENTE
// ========================================

app.delete("/api/clientes/:id", async (req, res) => {
  const clienteId = Number(req.params.id);

  if (!Number.isInteger(clienteId)) {
    return res.status(400).json({
      mensaje: "Identificador de cliente inválido."
    });
  }

  let conexion;

  try {
    conexion = await database.getConnection();
    await conexion.beginTransaction();

    const [clientes] = await conexion.query(
      "SELECT id FROM clientes WHERE id = ?",
      [clienteId]
    );

    if (!clientes.length) {
      await conexion.rollback();
      return res.status(404).json({
        mensaje: "No se encontró el cliente."
      });
    }

    await conexion.query(
      "DELETE FROM pagos WHERE cliente_id = ?",
      [clienteId]
    );

    await conexion.query(
      "DELETE FROM cuentas WHERE cliente_id = ?",
      [clienteId]
    );

    await conexion.query(
      "DELETE FROM clientes WHERE id = ?",
      [clienteId]
    );

    await conexion.commit();

    res.json({
      mensaje: "Cliente eliminado correctamente."
    });
  } catch (error) {
    if (conexion) await conexion.rollback();

    console.error("Error al eliminar cliente:", error.message);

    res.status(500).json({
      mensaje: "No se pudo eliminar el cliente."
    });
  } finally {
    if (conexion) conexion.release();
  }
});

// ========================================
// MOSTRAR ARCHIVOS DE LA APLICACIÓN
// ========================================

app.use(express.static(path.join(__dirname)));

// ========================================
// INICIAR SERVIDOR
// ========================================

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Servidor funcionando en el puerto ${PORT}`);
});

