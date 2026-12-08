import bcrypt from "bcryptjs";

export const hashSenha = (senha: string) => bcrypt.hash(senha, 12);
export const verificarSenha = (senha: string, hash: string) => bcrypt.compare(senha, hash);
