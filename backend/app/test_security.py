from app.core.security import hash_password, verify_password, create_access_token, decode_access_token
import uuid

# Prueba 1: hashing
pw = "mi_password_123"
hashed = hash_password(pw)
print("Hash generado:", hashed[:30], "...")
print("Verifica correcto:", verify_password(pw, hashed))       # debe ser True
print("Verifica incorrecto:", verify_password("otra", hashed))  # debe ser False

# Prueba 2: JWT
user_id = uuid.uuid4()
session_id = uuid.uuid4()
token = create_access_token(user_id, session_id)
print("\nToken generado:", token[:40], "...")

decoded = decode_access_token(token)
print("UUID decodificado coincide:", decoded is not None and decoded["user_id"] == user_id)  # debe ser True
print("Session decodificada coincide:", decoded is not None and decoded["session_id"] == session_id)  # debe ser True

# Prueba 3: token inválido
print("Token basura decodifica a None:", decode_access_token("token.invalido.aqui") is None)  # debe ser True