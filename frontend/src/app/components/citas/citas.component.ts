import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { J3MotorsService } from '../../services/j3motors.service';
import { AuthService } from '../../services/auth.service'; 
import { Cita, Servicio } from '../../models/models';

@Component({
  selector: 'app-citas',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './citas.component.html',
  styles: [`
    .form-control, .form-select {
      background-color: #12141a;
      border: 1px solid #2d3342;
      color: #fff;
      padding: 12px 16px;
    }
    .form-control:focus, .form-select:focus {
      background-color: #161922;
      border-color: #ff5500;
      box-shadow: 0 0 0 0.25rem rgba(255, 85, 0, 0.25);
      color: #fff;
    }
    .form-label {
      font-size: 0.88rem;
      font-weight: 600;
      color: #c4c9d4;
    }
    .appointment-card {
      background: #181b22;
      border: 1px solid #2c3240;
      border-radius: 12px;
    }
    .cita-card-admin {
      cursor: pointer;
      transition: border-color 0.2s, transform 0.2s;
    }
    .cita-card-admin:hover {
      border-color: #ff5500 !important;
      transform: translateY(-2px);
    }
    .detalle-item {
      display: flex;
      justify-content: space-between;
      gap: 10px;
      padding: 8px 0;
      border-bottom: 1px solid #2d3342;
      font-size: 0.92rem;
    }
    .detalle-item .label {
      color: #c4c9d4;
      font-weight: 600;
      white-space: nowrap;
    }
    .detalle-item .valor {
      color: #fff;
      text-align: right;
      word-break: break-word;
    }
  `]
})
export class CitasComponent implements OnInit {
  serviciosDisponibles: Servicio[] = [];
  citasRegistradas: Cita[] = [];
  esAdmin = false; 

  nuevaCita: Cita = {
    nombreCliente: '',
    telefono: '',
    email: '',
    modeloMoto: '',
    placa: '',
    tipoServicio: 'Otro Servicio / Diagnóstico General', // Valor por defecto seguro
    fechaCita: '',
    horaCita: '08:00 AM',
    observaciones: ''
  };

  enviando = false;
  mensajeExito = '';
  mensajeError = '';

  // Variables para el modal de detalle de cita (solo admin)
  mostrarModalDetalle = false;
  citaSeleccionada: Cita | null = null;
  actualizandoEstado = false;

  // Fecha mínima permitida: hoy (formato yyyy-mm-dd para el atributo [min] del input date)
  fechaMinima: string = this.calcularFechaMinima();

  private calcularFechaMinima(): string {
    const hoy = new Date();
    const yyyy = hoy.getFullYear();
    const mm = String(hoy.getMonth() + 1).padStart(2, '0');
    const dd = String(hoy.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  constructor(
    private j3Service: J3MotorsService,
    private authService: AuthService 
  ) {}

  ngOnInit(): void {
    this.esAdmin = this.authService.hasRole('ROLE_ADMIN');
    this.cargarServicios();
    this.cargarCitas();
  }

  cargarServicios(): void {
    this.j3Service.getServicios().subscribe({
      next: (data) => {
        this.serviciosDisponibles = data;
        // 👇 CORREGIDO: Leemos el nombre del primer elemento del array de forma segura
        if (data && data.length > 0) {
          this.nuevaCita.tipoServicio = data[0].nombre; 
        }
      },
      error: (err) => console.error("Error al cargar servicios:", err)
    });
  }

  cargarCitas(): void {
    this.j3Service.getCitas().subscribe({
      next: (data) => {
        // 👇 Sincroniza los datos reales del backend con la lista del HTML
        this.citasRegistradas = data;
        // Si es admin, las citas ya pasadas se borran automáticamente
        if (this.esAdmin) {
          this.eliminarCitasPasadas();
        }
      },
      error: (err) => {
        console.error("Error al conectar con las citas de Spring Boot:", err);
      }
    });
  }

  // Elimina (solo admin) las citas cuya fecha ya pasó
  private eliminarCitasPasadas(): void {
    const pasadas = this.citasRegistradas.filter(c => c.fechaCita && c.fechaCita < this.fechaMinima);
    if (pasadas.length === 0) return;

    pasadas.forEach(c => {
      if (c.id != null) {
        this.j3Service.eliminarCita(c.id).subscribe({
          error: (err) => console.warn('No se pudo eliminar la cita pasada #' + c.id, err)
        });
      }
    });
    this.citasRegistradas = this.citasRegistradas.filter(c => !pasadas.includes(c));
  }

  // Abre el modal con el detalle de la cita seleccionada
  verDetalleCita(cita: Cita): void {
    this.citaSeleccionada = cita;
    this.mostrarModalDetalle = true;
  }

  cerrarModalDetalle(): void {
    this.mostrarModalDetalle = false;
    this.citaSeleccionada = null;
  }

  // Cambia el estado de la cita (PENDIENTE / COMPLETADA / CANCELADA)
  cambiarEstadoCita(estado: string): void {
    if (!this.citaSeleccionada || this.citaSeleccionada.id == null) return;

    this.actualizandoEstado = true;
    this.j3Service.actualizarEstadoCita(this.citaSeleccionada.id, estado).subscribe({
      next: (citaActualizada) => {
        this.actualizandoEstado = false;
        const index = this.citasRegistradas.findIndex(c => c.id === citaActualizada.id);
        if (index !== -1) {
          this.citasRegistradas[index] = citaActualizada;
        }
        this.citaSeleccionada = citaActualizada;
        this.mensajeExito = `Cita #${citaActualizada.id} marcada como ${estado}.`;
      },
      error: (err) => {
        this.actualizandoEstado = false;
        this.mensajeError = 'No se pudo actualizar el estado de la cita.';
        console.error(err);
      }
    });
  }

  agendarCita(): void {
    if (!this.nuevaCita.nombreCliente || !this.nuevaCita.telefono || !this.nuevaCita.modeloMoto || !this.nuevaCita.fechaCita) {
      this.mensajeError = 'Por favor completa todos los campos requeridos (*).';
      return;
    }

    // Validación de celular peruano: 9 dígitos y empieza con 9
    if (!/^9\d{8}$/.test(this.nuevaCita.telefono.trim())) {
      this.mensajeError = 'El celular debe tener exactamente 9 dígitos y empezar con 9 (ej. 987654321).';
      return;
    }

    // Validación de fecha: no se permiten fechas anteriores a hoy
    if (this.nuevaCita.fechaCita < this.fechaMinima) {
      this.mensajeError = 'No puedes agendar la cita con una fecha anterior a hoy.';
      return;
    }

    this.enviando = true;
    this.mensajeError = '';
    this.mensajeExito = '';

    this.j3Service.registrarCita(this.nuevaCita).subscribe({
      next: (citaCreada) => {
        this.enviando = false;
        this.mensajeExito = `¡Cita agendada con éxito! Código de turno #${citaCreada.id || 'J3-OK'}.`;
        
        // Añadimos la nueva cita al inicio de la lista para ver el cambio inmediato
        this.citasRegistradas.unshift(citaCreada);
        
        // Reset del formulario
        this.nuevaCita = {
          nombreCliente: '',
          telefono: '',
          email: '',
          modeloMoto: '',
          placa: '',
          tipoServicio: this.serviciosDisponibles.length > 0 ? this.serviciosDisponibles[0].nombre : 'Otro Servicio / Diagnóstico General',
          fechaCita: '',
          horaCita: '08:00 AM',
          observaciones: ''
        };
      },
      error: () => {
        this.enviando = false;
        this.mensajeError = 'Ocurrió un error al agendar la cita. Inténtalo de nuevo.';
      }
    });
  }
}
