UPDATE "User"
SET "username" = 'AI' || CHR(29992) || CHR(25143) || '_' || LPAD("id"::TEXT, 5, '0')
WHERE "username" LIKE 'AI??\_%' ESCAPE '\';
