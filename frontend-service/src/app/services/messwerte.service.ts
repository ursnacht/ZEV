import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { getRuntimeConfig } from '../runtime-config';
import { Verteilmodus } from '../models/einstellungen.model';

export interface CalculationResponse {
  status: string;
  algorithm?: string;
  processedTimestamps: number;
  processedRecords: number;
  dateFrom: string;
  dateTo: string;
  totalSolarProduced: number;
  totalDistributed: number;
  message?: string;
}

export interface CalculationProgress {
  total: number;
  processed: number;
}

export interface MesswertData {
  zeit: string;
  total: number;
  zev: number;
}

@Injectable({
  providedIn: 'root'
})
export class MesswerteService {
  private apiUrl = `${getRuntimeConfig().apiBaseUrl}/api/messwerte`;

  constructor(private http: HttpClient) { }

  calculateDistribution(dateFrom: string, dateTo: string, algorithm: string = 'EQUAL_SHARE'): Observable<CalculationResponse> {
    const params = new HttpParams()
      .set('dateFrom', dateFrom)
      .set('dateTo', dateTo)
      .set('algorithm', algorithm);

    return this.http.post<CalculationResponse>(`${this.apiUrl}/calculate-distribution`, null, { params });
  }

  getCalculationProgress(): Observable<CalculationProgress> {
    return this.http.get<CalculationProgress>(`${this.apiUrl}/calculation-progress`);
  }

  getMesswerteByEinheit(einheitId: number, dateFrom: string, dateTo: string): Observable<MesswertData[]> {
    const params = new HttpParams()
      .set('einheitId', einheitId.toString())
      .set('dateFrom', dateFrom)
      .set('dateTo', dateTo);

    return this.http.get<MesswertData[]>(`${this.apiUrl}/by-einheit`, { params });
  }

  /** Der Verteilmodus des Mandanten — bestimmt, wie der ZEV-Anteil zustande kommt. */
  getVerteilmodus(): Observable<Verteilmodus> {
    return this.http.get<{ verteilmodus: Verteilmodus }>(`${this.apiUrl}/verteilmodus`)
      .pipe(map(antwort => antwort.verteilmodus));
  }
}
