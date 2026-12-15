import React from 'react';
import {
  CreditCard, Briefcase, Flag, FileText, Phone, Mail, Home, DollarSign,
  Car, AlertTriangle, Globe, File, Landmark, Calendar, MapPin,
  Clock, Key, Lock, Shield, Trophy, Heart, Star, Zap, ShoppingCart,
  Camera, Video, Music, Search, Link, Hash, Square
} from 'lucide-react';

export const DETAIL_ICONS_LIST: Array<{ id: string; label: string }> = [
  { id: 'id', label: 'Documento / ID' },
  { id: 'money', label: 'Valor / Dinheiro' },
  { id: 'calendar', label: 'Data' },
  { id: 'briefcase', label: 'Cargo / Trabalho' },
  { id: 'map', label: 'Local / Endereço' },
  { id: 'phone', label: 'Telefone' },
  { id: 'mail', label: 'E-mail' },
  { id: 'bank', label: 'Banco / Conta' },
  { id: 'file', label: 'Arquivo / Processo' },
  { id: 'car', label: 'Veículo' },
  { id: 'alert', label: 'Alerta / Risco' },
  { id: 'home', label: 'Residência / Imóvel' },
  { id: 'globe', label: 'Site / Domínio' },
  { id: 'flag', label: 'País / UF / Marcador' },
  { id: 'credit', label: 'Cartão / Pagamento' },
  { id: 'clock', label: 'Horário / Duração' },
  { id: 'key', label: 'Chave / Acesso' },
  { id: 'lock', label: 'Restrição / Sigilo' },
  { id: 'shield', label: 'Segurança / Órgão' },
  { id: 'trophy', label: 'Prêmio / Destaque' },
  { id: 'heart', label: 'Vínculo Pessoal' },
  { id: 'star', label: 'Favorito / Prioridade' },
  { id: 'zap', label: 'Evento Rápido / PIX' },
  { id: 'cart', label: 'Compra / Contrato' },
  { id: 'camera', label: 'Foto / Registro' },
  { id: 'video', label: 'Vídeo / Gravação' },
  { id: 'music', label: 'Áudio / Escuta' },
  { id: 'search', label: 'Investigação / Busca' },
  { id: 'link', label: 'URL / Referência' },
  { id: 'hash', label: 'Código / Protocolo' },
];

export const DetailIcon: React.FC<{ iconName: string; size?: number; className?: string }> = ({
  iconName,
  size = 14,
  className = '',
}) => {
  switch (iconName) {
    case 'id': return <FileText size={size} className={className} />;
    case 'calendar': return <Calendar size={size} className={className} />;
    case 'briefcase': return <Briefcase size={size} className={className} />;
    case 'map': return <MapPin size={size} className={className} />;
    case 'credit': return <CreditCard size={size} className={className} />;
    case 'flag': return <Flag size={size} className={className} />;
    case 'phone': return <Phone size={size} className={className} />;
    case 'mail': return <Mail size={size} className={className} />;
    case 'home': return <Home size={size} className={className} />;
    case 'money': return <DollarSign size={size} className={className} />;
    case 'car': return <Car size={size} className={className} />;
    case 'alert': return <AlertTriangle size={size} className={className} />;
    case 'globe': return <Globe size={size} className={className} />;
    case 'file': return <File size={size} className={className} />;
    case 'bank': return <Landmark size={size} className={className} />;
    case 'clock': return <Clock size={size} className={className} />;
    case 'key': return <Key size={size} className={className} />;
    case 'lock': return <Lock size={size} className={className} />;
    case 'shield': return <Shield size={size} className={className} />;
    case 'trophy': return <Trophy size={size} className={className} />;
    case 'heart': return <Heart size={size} className={className} />;
    case 'star': return <Star size={size} className={className} />;
    case 'zap': return <Zap size={size} className={className} />;
    case 'cart': return <ShoppingCart size={size} className={className} />;
    case 'camera': return <Camera size={size} className={className} />;
    case 'video': return <Video size={size} className={className} />;
    case 'music': return <Music size={size} className={className} />;
    case 'search': return <Search size={size} className={className} />;
    case 'link': return <Link size={size} className={className} />;
    case 'hash': return <Hash size={size} className={className} />;
    default: return <Square size={size} className={className} />;
  }
};
