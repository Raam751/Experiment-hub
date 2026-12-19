ALTER TABLE experiments DROP CONSTRAINT experiments_demo_template_check;
ALTER TABLE experiments ALTER COLUMN demo_template SET DEFAULT 'generic';
ALTER TABLE experiments ADD CONSTRAINT experiments_demo_template_check CHECK (demo_template IN ('generic','homepage','checkout'));
ALTER TABLE experiments ADD COLUMN conversion_definition TEXT NOT NULL DEFAULT '';
ALTER TABLE variants ADD COLUMN description TEXT NOT NULL DEFAULT '';
ALTER TABLE variants ADD COLUMN implementation_key VARCHAR(120) NOT NULL DEFAULT '';
