// Verified synthetic SQL result previews using query-50-examples fixture.
export const sqlPreviewResults={
  "SELECT * FROM software LIMIT 20;": {
    "headers": [
      "product",
      "productId",
      "vendor",
      "purchased",
      "group",
      "version"
    ],
    "rows": [
      [
        "AutoCAD",
        "A",
        "Autodesk",
        20,
        "CAD",
        "2026"
      ],
      [
        "Inventor",
        "B",
        "Autodesk",
        10,
        "CAD",
        "2026"
      ]
    ]
  },
  "SELECT product, vendor, purchased FROM software WHERE purchased > 0 ORDER BY purchased DESC LIMIT 50;": {
    "headers": [
      "product",
      "vendor",
      "purchased"
    ],
    "rows": [
      [
        "AutoCAD",
        "Autodesk",
        20
      ],
      [
        "Inventor",
        "Autodesk",
        10
      ]
    ]
  },
  "SELECT product, COUNT(DISTINCT user_id) AS users FROM software_usage GROUP BY product ORDER BY users DESC LIMIT 20;": {
    "headers": [
      "product",
      "users"
    ],
    "rows": [
      [
        "AutoCAD",
        2
      ],
      [
        "Inventor",
        1
      ]
    ]
  },
  "SELECT product, COUNT(DISTINCT device) AS devices FROM software_usage GROUP BY product ORDER BY devices DESC LIMIT 20;": {
    "headers": [
      "product",
      "devices"
    ],
    "rows": [
      [
        "AutoCAD",
        2
      ],
      [
        "Inventor",
        1
      ]
    ]
  },
  "SELECT product, version, COUNT(*) AS observations FROM software_usage GROUP BY product, version ORDER BY observations DESC LIMIT 50;": {
    "headers": [
      "product",
      "version",
      "observations"
    ],
    "rows": [
      [
        "AutoCAD",
        "2026",
        2
      ],
      [
        "Inventor",
        "2026",
        1
      ]
    ]
  },
  "SELECT vendor, SUM(purchased) AS seats, AVG(purchased) AS average_seats, MAX(purchased) AS max_seats FROM software GROUP BY vendor ORDER BY seats DESC;": {
    "headers": [
      "vendor",
      "seats",
      "average_seats",
      "max_seats"
    ],
    "rows": [
      [
        "Autodesk",
        30,
        15,
        20
      ],
      [
        "Siemens",
        8,
        8,
        8
      ]
    ]
  },
  "SELECT date, COUNT(*) AS observations FROM software_usage GROUP BY date ORDER BY date DESC LIMIT 30;": {
    "headers": [
      "date",
      "observations"
    ],
    "rows": [
      [
        "2026-12-04",
        1
      ],
      [
        "2026-12-03",
        1
      ]
    ]
  },
  "SELECT project, COUNT(*) AS launches FROM utility_usage GROUP BY project ORDER BY launches DESC LIMIT 30;": {
    "headers": [
      "project",
      "launches"
    ],
    "rows": [
      [
        "P01",
        2
      ],
      [
        "P02",
        1
      ]
    ]
  },
  "SELECT utility, COUNT(DISTINCT user) AS users FROM utility_usage GROUP BY utility ORDER BY users DESC LIMIT 30;": {
    "headers": [
      "utility",
      "users"
    ],
    "rows": [
      [
        "Export",
        1
      ],
      [
        "Import",
        1
      ]
    ]
  },
  "SELECT project, product, COUNT(*) AS launches FROM utility_usage GROUP BY project, product ORDER BY launches DESC LIMIT 50;": {
    "headers": [
      "project",
      "product",
      "launches"
    ],
    "rows": [
      [
        "P01",
        "AutoCAD",
        1
      ],
      [
        "P02",
        "AutoCAD",
        1
      ]
    ]
  },
  "SELECT s.product, COUNT(u.user_id) AS users FROM software AS s LEFT JOIN software_usage AS u ON s.product = u.product GROUP BY s.product ORDER BY users DESC;": {
    "headers": [
      "product",
      "users"
    ],
    "rows": [
      [
        "AutoCAD",
        2
      ],
      [
        "Inventor",
        1
      ]
    ]
  },
  "SELECT product FROM software WHERE purchased BETWEEN 5 AND 10;": {
    "headers": [
      "product"
    ],
    "rows": [
      [
        "Inventor"
      ],
      [
        "NX"
      ]
    ]
  },
  "SELECT product FROM software WHERE purchased IS NULL;": {
    "headers": [
      "product"
    ],
    "rows": []
  },
  "SELECT product FROM software WHERE product LIKE 'A%';": {
    "headers": [
      "product"
    ],
    "rows": [
      [
        "AutoCAD"
      ]
    ]
  },
  "SELECT product FROM software WHERE product IN (SELECT product FROM software_usage);": {
    "headers": [
      "product"
    ],
    "rows": [
      [
        "AutoCAD"
      ],
      [
        "Inventor"
      ]
    ]
  },
  "SELECT product FROM software WHERE purchased > (SELECT AVG(purchased) FROM software);": {
    "headers": [
      "product"
    ],
    "rows": [
      [
        "AutoCAD"
      ]
    ]
  },
  "WITH active AS (SELECT product FROM software_usage) SELECT product FROM active;": {
    "headers": [
      "product"
    ],
    "rows": [
      [
        "AutoCAD"
      ],
      [
        "AutoCAD"
      ]
    ]
  },
  "SELECT product FROM software WHERE EXISTS (SELECT product FROM software_usage);": {
    "headers": [
      "product"
    ],
    "rows": [
      [
        "AutoCAD"
      ],
      [
        "Inventor"
      ]
    ]
  },
  "SELECT product, ROW_NUMBER() OVER (PARTITION BY vendor ORDER BY purchased) AS n, RANK() OVER (PARTITION BY vendor ORDER BY purchased) AS r, DENSE_RANK() OVER (PARTITION BY vendor ORDER BY purchased) AS d FROM software ORDER BY product;": {
    "headers": [
      "product",
      "n",
      "r",
      "d"
    ],
    "rows": [
      [
        "AutoCAD",
        2,
        2,
        2
      ],
      [
        "Inventor",
        1,
        1,
        1
      ]
    ]
  },
  "SELECT product, LAG(purchased) OVER (PARTITION BY vendor ORDER BY product) AS prev, LEAD(purchased) OVER (PARTITION BY vendor ORDER BY product) AS next FROM software ORDER BY product;": {
    "headers": [
      "product",
      "prev",
      "next"
    ],
    "rows": [
      [
        "AutoCAD",
        null,
        10
      ],
      [
        "Inventor",
        20,
        null
      ]
    ]
  },
  "SELECT product, SUM(purchased) OVER (PARTITION BY vendor ORDER BY product ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS running FROM software ORDER BY product;": {
    "headers": [
      "product",
      "running"
    ],
    "rows": [
      [
        "AutoCAD",
        20
      ],
      [
        "Inventor",
        30
      ]
    ]
  },
  "SELECT product FROM software UNION SELECT product FROM software_usage;": {
    "headers": [
      "product"
    ],
    "rows": [
      [
        "AutoCAD"
      ],
      [
        "Inventor"
      ]
    ]
  },
  "SELECT product FROM software UNION ALL SELECT product FROM software_usage;": {
    "headers": [
      "product"
    ],
    "rows": [
      [
        "AutoCAD"
      ],
      [
        "Inventor"
      ]
    ]
  },
  "SELECT product FROM software INTERSECT SELECT product FROM software_usage;": {
    "headers": [
      "product"
    ],
    "rows": [
      [
        "AutoCAD"
      ],
      [
        "Inventor"
      ]
    ]
  },
  "SELECT product FROM software EXCEPT SELECT product FROM software_usage;": {
    "headers": [
      "product"
    ],
    "rows": []
  },
  "SELECT ABS(purchased) AS a, ROUND(purchased, 1) AS b, FLOOR(purchased) AS c, CEIL(purchased) AS d FROM software;": {
    "headers": [
      "a",
      "b",
      "c",
      "d"
    ],
    "rows": [
      [
        20,
        20,
        20,
        20
      ],
      [
        10,
        10,
        10,
        10
      ]
    ]
  },
  "SELECT UPPER(product) AS a, LOWER(product) AS b, TRIM(product) AS c, LENGTH(product) AS d FROM software;": {
    "headers": [
      "a",
      "b",
      "c",
      "d"
    ],
    "rows": [
      [
        "AUTOCAD",
        "autocad",
        "AutoCAD",
        7
      ],
      [
        "INVENTOR",
        "inventor",
        "Inventor",
        8
      ]
    ]
  },
  "SELECT CONCAT(product, 'X') AS a, SUBSTRING(product, 2, 3) AS b, REPLACE(product, 'b', 'Z') AS c FROM software;": {
    "headers": [
      "a",
      "b",
      "c"
    ],
    "rows": [
      [
        "AutoCADX",
        "uto",
        "AutoCAD"
      ],
      [
        "InventorX",
        "nve",
        "Inventor"
      ]
    ]
  },
  "SELECT COALESCE(vendor, 'Unknown') AS a, NULLIF(purchased, 5.25) AS b FROM software;": {
    "headers": [
      "a",
      "b"
    ],
    "rows": [
      [
        "Autodesk",
        20
      ],
      [
        "Autodesk",
        10
      ]
    ]
  },
  "SELECT YEAR(date) AS y, MONTH(date) AS m, DAY(date) AS d, DATE(date) AS dt FROM software_usage ORDER BY d;": {
    "headers": [
      "y",
      "m",
      "d",
      "dt"
    ],
    "rows": [
      [
        2026,
        12,
        1,
        "2026-12-01"
      ],
      [
        2026,
        12,
        2,
        "2026-12-02"
      ]
    ]
  },
  "SELECT product FROM software ORDER BY product;": {
    "headers": [
      "product"
    ],
    "rows": [
      [
        "AutoCAD"
      ],
      [
        "Inventor"
      ]
    ]
  },
  "SELECT vendor, COUNT(*) AS products FROM software GROUP BY vendor ORDER BY products DESC;": {
    "headers": [
      "vendor",
      "products"
    ],
    "rows": [
      [
        "Autodesk",
        2
      ],
      [
        "Siemens",
        1
      ]
    ]
  },
  "SELECT vendor, SUM(purchased) AS seats FROM software GROUP BY vendor ORDER BY seats DESC;": {
    "headers": [
      "vendor",
      "seats"
    ],
    "rows": [
      [
        "Autodesk",
        30
      ],
      [
        "Siemens",
        8
      ]
    ]
  },
  "SELECT product, purchased FROM software WHERE purchased BETWEEN 8 AND 20;": {
    "headers": [
      "product",
      "purchased"
    ],
    "rows": [
      [
        "AutoCAD",
        20
      ],
      [
        "Inventor",
        10
      ]
    ]
  },
  "SELECT product FROM software WHERE vendor IS NOT NULL;": {
    "headers": [
      "product"
    ],
    "rows": [
      [
        "AutoCAD"
      ],
      [
        "Inventor"
      ]
    ]
  },
  "SELECT product FROM software WHERE vendor LIKE 'Auto%';": {
    "headers": [
      "product"
    ],
    "rows": [
      [
        "AutoCAD"
      ],
      [
        "Inventor"
      ]
    ]
  },
  "SELECT DISTINCT vendor FROM software;": {
    "headers": [
      "vendor"
    ],
    "rows": [
      [
        "Autodesk"
      ],
      [
        "Siemens"
      ]
    ]
  },
  "SELECT product, YEAR(date) AS year FROM software_usage;": {
    "headers": [
      "product",
      "year"
    ],
    "rows": [
      [
        "AutoCAD",
        2026
      ],
      [
        "AutoCAD",
        2026
      ]
    ]
  },
  "SELECT product, MONTH(date) AS month FROM software_usage;": {
    "headers": [
      "product",
      "month"
    ],
    "rows": [
      [
        "AutoCAD",
        12
      ],
      [
        "AutoCAD",
        12
      ]
    ]
  },
  "SELECT product, COUNT(*) AS observations FROM software_usage GROUP BY product;": {
    "headers": [
      "product",
      "observations"
    ],
    "rows": [
      [
        "AutoCAD",
        2
      ],
      [
        "Inventor",
        1
      ]
    ]
  },
  "SELECT product, COUNT(DISTINCT device) AS devices FROM software_usage GROUP BY product;": {
    "headers": [
      "product",
      "devices"
    ],
    "rows": [
      [
        "AutoCAD",
        2
      ],
      [
        "Inventor",
        1
      ]
    ]
  },
  "SELECT product, COUNT(DISTINCT user_id) AS users FROM software_usage GROUP BY product;": {
    "headers": [
      "product",
      "users"
    ],
    "rows": [
      [
        "AutoCAD",
        2
      ],
      [
        "Inventor",
        1
      ]
    ]
  },
  "SELECT utility, COUNT(*) AS launches FROM utility_usage GROUP BY utility;": {
    "headers": [
      "utility",
      "launches"
    ],
    "rows": [
      [
        "Export",
        2
      ],
      [
        "Import",
        1
      ]
    ]
  },
  "SELECT project, COUNT(*) AS launches FROM utility_usage GROUP BY project;": {
    "headers": [
      "project",
      "launches"
    ],
    "rows": [
      [
        "P01",
        2
      ],
      [
        "P02",
        1
      ]
    ]
  },
  "SELECT DISTINCT project FROM utility_usage;": {
    "headers": [
      "project"
    ],
    "rows": [
      [
        "P01"
      ],
      [
        "P02"
      ]
    ]
  },
  "SELECT product, UPPER(version) AS version FROM software;": {
    "headers": [
      "product",
      "version"
    ],
    "rows": [
      [
        "AutoCAD",
        "2026"
      ],
      [
        "Inventor",
        "2026"
      ]
    ]
  },
  "SELECT product FROM software WHERE product IN ('AutoCAD', 'NX');": {
    "headers": [
      "product"
    ],
    "rows": [
      [
        "AutoCAD"
      ],
      [
        "NX"
      ]
    ]
  },
  "SELECT product, purchased FROM software WHERE purchased > (SELECT AVG(purchased) FROM software);": {
    "headers": [
      "product",
      "purchased"
    ],
    "rows": [
      [
        "AutoCAD",
        20
      ]
    ]
  },
  "SELECT product, DATE(date) AS used_on FROM software_usage;": {
    "headers": [
      "product",
      "used_on"
    ],
    "rows": [
      [
        "AutoCAD",
        "2026-12-01"
      ],
      [
        "AutoCAD",
        "2026-12-02"
      ]
    ]
  },
  "SELECT COUNT(*) AS total FROM software;": {
    "headers": [
      "total"
    ],
    "rows": [
      [
        3
      ]
    ]
  }
};
