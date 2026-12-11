export const validateSchema = (schema) => (req, res, next) => {
  const result = schema.safeParse(req.body ?? {});
  if (!result.success) {
    const issues = result.error.issues ?? result.error.errors ?? [];
    return res
      .status(400)
      .json({ message: issues.map((e) => e.message).join(", ") });
  }
  req.body = result.data;
  next();
};
