INSERT INTO nodes (name, architecture, memory_gb, max_watts, active)
SELECT 'NVIDIA RTX 4070 Node', 'CUDA Ada Lovelace', 12, 200, 1
WHERE NOT EXISTS (SELECT 1 FROM nodes WHERE name = 'NVIDIA RTX 4070 Node');

INSERT INTO nodes (name, architecture, memory_gb, max_watts, active)
SELECT 'Raspberry Pi 5', 'ARM Cortex-A76', 8, 25, 1
WHERE NOT EXISTS (SELECT 1 FROM nodes WHERE name = 'Raspberry Pi 5');

INSERT INTO nodes (name, architecture, memory_gb, max_watts, active)
SELECT 'ESP32-S3 DevKit', 'Xtensa LX7', 0.5, 5, 1
WHERE NOT EXISTS (SELECT 1 FROM nodes WHERE name = 'ESP32-S3 DevKit');
